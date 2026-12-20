import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { pool } from "./db";
import { sha256 } from "./crypto";
import { clientIp, isSecureRequest, shouldRefreshSession } from "./auth";

export const ADMIN_SESSION_TTL = 15 * 86400;

export type Admin = {
  id: string;
  email: string;
  role: "owner" | "manager" | "support";
};

let dummyHashPromise: Promise<string> | null = null;
function getDummyHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2.hash("dummy-admin-password", { type: argon2.argon2id });
  }
  return dummyHashPromise;
}

export async function adminLogin(
  email: string | null | undefined,
  password: string,
  req: Request
): Promise<Admin | "locked" | null> {
  const ip = clientIp(req);
  const key = email ? `admin:${email.trim().toLowerCase()}` : `admin:pass:${ip ?? "local"}`;

  const {
    rows: [counts],
  } = await pool.query(
    `SELECT count(*) FILTER (WHERE identifier = $1)::int AS by_id,
            count(*) FILTER (WHERE ip = $2 AND $2 IS NOT NULL)::int AS by_ip
       FROM login_attempts
      WHERE NOT success AND created_at > now() - interval '15 minutes'`,
    [key, ip]
  );
  if (counts.by_id >= 5 || counts.by_ip >= 20) return "locked";

  const { rows } = email
    ? await pool.query(
        `SELECT id, email, password_hash, role, active FROM admin_users WHERE email = $1`,
        [email.trim()]
      )
    : await pool.query(
        `SELECT id, email, password_hash, role, active
           FROM admin_users
          WHERE active = true
          ORDER BY CASE WHEN role = 'owner' THEN 0 ELSE 1 END, created_at ASC`
      );

  let matched: { id: string; email: string; role: "owner" | "manager" | "support" } | null = null;
  if (rows.length === 0) {
    await argon2.verify(await getDummyHash(), password).catch(() => false);
  } else {
    for (const r of rows) {
      if (!r.active) continue;
      const ok = await argon2.verify(r.password_hash, password).catch(() => false);
      if (ok && !matched) {
        matched = { id: r.id, email: r.email, role: r.role };
      }
    }
  }

  await pool.query(`INSERT INTO login_attempts (identifier, ip, success) VALUES ($1, $2, $3)`, [
    key,
    ip,
    Boolean(matched),
  ]);

  if (!matched) return null;

  const token = randomBytes(32).toString("base64url");
  const ttl = ADMIN_SESSION_TTL;
  await pool.query(
    `INSERT INTO admin_sessions (token_hash, admin_id, expires_at, ip, user_agent)
     VALUES ($1, $2, now() + make_interval(secs => $3), $4, $5)`,
    [sha256(token), matched.id, ttl, ip, req.headers.get("user-agent")]
  );

  const jar = await cookies();
  jar.set("asid", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSecureRequest(req),
    maxAge: ttl,
  });

  await audit(matched.id, "admin/login", { email: matched.email }, ip, "admin", matched.id);
  return matched;
}

export async function getAdmin(): Promise<Admin | null> {
  const token = (await cookies()).get("asid")?.value;
  if (!token) return null;
  const { rows } = await pool.query(
    `SELECT a.id, a.email, a.role
       FROM admin_sessions s
       JOIN admin_users a ON a.id = s.admin_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND a.active = true`,
    [sha256(token)]
  );
  return (rows[0] as Admin | undefined) ?? null;
}

export async function refreshAdminSession(req: Request): Promise<void> {
  const jar = await cookies();
  const token = jar.get("asid")?.value;
  if (!token) return;
  const hash = sha256(token);
  const { rows } = await pool.query(
    `SELECT s.expires_at
       FROM admin_sessions s
       JOIN admin_users a ON a.id = s.admin_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND a.active = true`,
    [hash]
  );
  const row = rows[0] as { expires_at: Date } | undefined;
  if (!row || !shouldRefreshSession(row.expires_at, ADMIN_SESSION_TTL)) return;

  await pool.query(
    `UPDATE admin_sessions SET expires_at = now() + make_interval(secs => $2) WHERE token_hash = $1`,
    [hash, ADMIN_SESSION_TTL]
  );
  jar.set("asid", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSecureRequest(req),
    maxAge: ADMIN_SESSION_TTL,
  });
}

export async function adminLogout() {
  const jar = await cookies();
  const token = jar.get("asid")?.value;
  if (token) {
    await pool.query(`DELETE FROM admin_sessions WHERE token_hash = $1`, [sha256(token)]);
  }
  jar.delete("asid");
}

export async function audit(
  adminId: string | null,
  action: string,
  meta: unknown,
  ip: string | null,
  entityType?: string,
  entityId?: string
) {
  await pool.query(
    `INSERT INTO audit_logs (admin_id, action, entity_type, entity_id, meta, ip)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [adminId, action, entityType ?? null, entityId ?? null, JSON.stringify(meta ?? {}), ip]
  );
}
