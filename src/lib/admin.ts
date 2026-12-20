import argon2 from "argon2";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { pool } from "./db";
import { decrypt, hmac, normalizeCode, sha256 } from "./crypto";
import { clientIp, isSecureRequest, shouldRefreshSession } from "./auth";
import { sendAdminDiscordAlert } from "./adminSecurity";
import { verifyTotpCode } from "./totp";

export const ALLOWED_ADMIN_EMAIL = "support.kamigames@gmail.com";
export const ADMIN_SESSION_TTL = 15 * 86400;

export type Admin = {
  id: string;
  email: string;
  role: "owner" | "manager" | "support";
};

let adminSchemaPromise: Promise<void> | null = null;

/** Ensure 2FA + webhook columns exist and lock Admin Panel access exclusively to ALLOWED_ADMIN_EMAIL. */
export function ensureAdminSecuritySchema() {
  if (!adminSchemaPromise) {
    adminSchemaPromise = (async () => {
      await pool.query(`ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS totp_secret_enc bytea`);
      await pool.query(`ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS totp_pending_enc bytea`);
      await pool.query(`ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS totp_enabled boolean NOT NULL DEFAULT false`);
      await pool.query(
        `ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS totp_recovery_hashes jsonb NOT NULL DEFAULT '[]'::jsonb`
      );
      await pool.query(`ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS totp_last_step bigint`);
      await pool.query(`ALTER TABLE site_settings ADD COLUMN IF NOT EXISTS admin_discord_webhook_enc bytea`);
      await pool.query(
        `CREATE TABLE IF NOT EXISTS app_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`
      );

      const mig = await pool.query(
        `INSERT INTO app_migrations (id) VALUES ('admin_single_email_v1') ON CONFLICT DO NOTHING RETURNING id`
      );
      if ((mig.rowCount ?? 0) > 0) {
        const existingAllowed = await pool.query(
          `SELECT id FROM admin_users WHERE lower(email) = $1 LIMIT 1`,
          [ALLOWED_ADMIN_EMAIL]
        );
        if ((existingAllowed.rowCount ?? 0) === 0) {
          await pool.query(
            `UPDATE admin_users
                SET email = $1, role = 'owner', active = true
              WHERE id = (
                SELECT id FROM admin_users
                ORDER BY CASE WHEN role = 'owner' THEN 0 ELSE 1 END, created_at ASC
                LIMIT 1
              )`,
            [ALLOWED_ADMIN_EMAIL]
          );
        }
        await pool.query(`UPDATE admin_users SET active = false WHERE lower(email) <> $1`, [ALLOWED_ADMIN_EMAIL]);
        await pool.query(
          `DELETE FROM admin_sessions s USING admin_users a WHERE s.admin_id = a.id AND lower(a.email) <> $1`,
          [ALLOWED_ADMIN_EMAIL]
        );
      }
    })().catch((err) => {
      adminSchemaPromise = null;
      throw err;
    });
  }
  return adminSchemaPromise;
}

let dummyHashPromise: Promise<string> | null = null;
function getDummyHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2.hash("dummy-admin-password", { type: argon2.argon2id });
  }
  return dummyHashPromise;
}

export async function issueAdminSession(admin: Admin, req: Request, auditAction = "admin/login", meta: unknown = { email: admin.email }) {
  const ip = clientIp(req);
  const token = randomBytes(32).toString("base64url");
  const ttl = ADMIN_SESSION_TTL;
  await pool.query(
    `INSERT INTO admin_sessions (token_hash, admin_id, expires_at, ip, user_agent)
     VALUES ($1, $2, now() + make_interval(secs => $3), $4, $5)`,
    [sha256(token), admin.id, ttl, ip, req.headers.get("user-agent")]
  );

  const jar = await cookies();
  jar.set("asid", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSecureRequest(req),
    maxAge: ttl,
  });

  await audit(admin.id, auditAction, meta, ip, "admin", admin.id);
}

function signChallenge(adminId: string, expMs: number, nonce: string): string {
  const payload = Buffer.from(JSON.stringify({ adminId, expMs, nonce })).toString("base64url");
  const sig = hmac(`2fa:${payload}`).toString("base64url");
  return `${payload}.${sig}`;
}

function verifyChallenge(cookieVal: string): { adminId: string } | null {
  const dot = cookieVal.indexOf(".");
  if (dot <= 0) return null;
  const payload = cookieVal.slice(0, dot);
  const sig = cookieVal.slice(dot + 1);
  const expected = hmac(`2fa:${payload}`).toString("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      adminId?: string;
      expMs?: number;
    };
    if (!parsed.adminId || !parsed.expMs || parsed.expMs < Date.now()) return null;
    return { adminId: parsed.adminId };
  } catch {
    return null;
  }
}

export type AdminLoginOutcome =
  | { status: "authenticated"; admin: Admin }
  | { status: "requires_2fa" }
  | { status: "locked" }
  | { status: "invalid" };

export async function adminLogin(
  email: string,
  password: string,
  req: Request
): Promise<AdminLoginOutcome> {
  await ensureAdminSecuritySchema();
  const ip = clientIp(req);
  const normalizedEmail = email.trim().toLowerCase();
  const key = `admin:${normalizedEmail}`;

  const {
    rows: [counts],
  } = await pool.query(
    `SELECT count(*) FILTER (WHERE identifier = $1)::int AS by_id,
            count(*) FILTER (WHERE ip = $2 AND $2 IS NOT NULL)::int AS by_ip
       FROM login_attempts
      WHERE NOT success AND created_at > now() - interval '15 minutes'`,
    [key, ip]
  );
  if (counts.by_id >= 5 || counts.by_ip >= 20) {
    await sendAdminDiscordAlert({
      title: "Admin Login Rate-Limited",
      description: "Multiple failed admin login attempts triggered a 15-minute lockout.",
      severity: "danger",
      fields: [
        { name: "Attempted Email", value: normalizedEmail || "unknown", inline: true },
        { name: "IP", value: ip ?? "local", inline: true },
      ],
    });
    return { status: "locked" };
  }

  if (normalizedEmail !== ALLOWED_ADMIN_EMAIL) {
    await argon2.verify(await getDummyHash(), password).catch(() => false);
    await pool.query(`INSERT INTO login_attempts (identifier, ip, success) VALUES ($1, $2, false)`, [key, ip]);
    await sendAdminDiscordAlert({
      title: "Unauthorized Admin Email Blocked",
      description: "Someone attempted to unlock the Admin Panel with a non-authorized email address.",
      severity: "danger",
      fields: [
        { name: "Attempted Email", value: normalizedEmail || "none", inline: true },
        { name: "IP", value: ip ?? "local", inline: true },
      ],
    });
    return { status: "invalid" };
  }

  const { rows } = await pool.query(
    `SELECT id, email, password_hash, role, active, totp_enabled, totp_secret_enc
       FROM admin_users
      WHERE lower(email) = $1 AND active = true
      LIMIT 1`,
    [ALLOWED_ADMIN_EMAIL]
  );

  const row = rows[0] as
    | {
        id: string;
        email: string;
        password_hash: string;
        role: "owner" | "manager" | "support";
        active: boolean;
        totp_enabled: boolean;
        totp_secret_enc: Buffer | null;
      }
    | undefined;

  const ok = await argon2.verify(row?.password_hash ?? (await getDummyHash()), password).catch(() => false);
  await pool.query(`INSERT INTO login_attempts (identifier, ip, success) VALUES ($1, $2, $3)`, [key, ip, Boolean(row && ok)]);

  if (!row || !ok) {
    await sendAdminDiscordAlert({
      title: "Failed Admin Login Attempt",
      description: "Incorrect admin password entered on `/admin/login`.",
      severity: "warn",
      fields: [
        { name: "Email", value: normalizedEmail, inline: true },
        { name: "IP", value: ip ?? "local", inline: true },
      ],
    });
    return { status: "invalid" };
  }

  const admin: Admin = { id: row.id, email: row.email, role: row.role };

  if (row.totp_enabled && row.totp_secret_enc) {
    const jar = await cookies();
    const challenge = signChallenge(row.id, Date.now() + 5 * 60 * 1000, randomBytes(12).toString("hex"));
    jar.set("asid_2fa", challenge, {
      httpOnly: true,
      sameSite: "lax",
      path: "/api/admin",
      secure: isSecureRequest(req),
      maxAge: 300,
    });
    return { status: "requires_2fa" };
  }

  await issueAdminSession(admin, req, "admin/login", { email: admin.email, twoFactor: false });
  await sendAdminDiscordAlert({
    title: "Admin Panel Unlocked",
    description: "Administrator signed in to the Admin Panel (2FA not enabled yet).",
    severity: "info",
    fields: [
      { name: "Email", value: admin.email, inline: true },
      { name: "IP", value: ip ?? "local", inline: true },
    ],
  });
  return { status: "authenticated", admin };
}

export async function verifyAdmin2FA(
  code: string,
  req: Request
): Promise<{ status: "authenticated"; admin: Admin } | { status: "locked" | "expired" | "invalid" }> {
  await ensureAdminSecuritySchema();
  const jar = await cookies();
  const rawChallenge = jar.get("asid_2fa")?.value;
  const challenge = rawChallenge ? verifyChallenge(rawChallenge) : null;
  if (!challenge) return { status: "expired" };

  const ip = clientIp(req);
  const key = `admin:2fa:${challenge.adminId}`;
  const {
    rows: [counts],
  } = await pool.query(
    `SELECT count(*) FILTER (WHERE identifier = $1)::int AS by_id,
            count(*) FILTER (WHERE ip = $2 AND $2 IS NOT NULL)::int AS by_ip
       FROM login_attempts
      WHERE NOT success AND created_at > now() - interval '15 minutes'`,
    [key, ip]
  );
  if (counts.by_id >= 5 || counts.by_ip >= 20) {
    return { status: "locked" };
  }

  const { rows } = await pool.query(
    `SELECT id, email, role, totp_secret_enc, totp_recovery_hashes, totp_last_step
       FROM admin_users
      WHERE id = $1 AND lower(email) = $2 AND active = true AND totp_enabled = true
      LIMIT 1`,
    [challenge.adminId, ALLOWED_ADMIN_EMAIL]
  );
  const row = rows[0] as
    | {
        id: string;
        email: string;
        role: "owner" | "manager" | "support";
        totp_secret_enc: Buffer | null;
        totp_recovery_hashes: string[] | null;
        totp_last_step: string | number | null;
      }
    | undefined;
  if (!row || !row.totp_secret_enc) return { status: "expired" };

  const secret = decrypt(row.totp_secret_enc);
  const lastStep = row.totp_last_step !== null ? Number(row.totp_last_step) : null;
  const totpCheck = verifyTotpCode(secret, code, Date.now(), 1, lastStep);

  let usedBackup = false;
  let updatedHashes: string[] | null = null;
  if (!totpCheck.valid) {
    const cleanCode = normalizeCode(code);
    const hashes = Array.isArray(row.totp_recovery_hashes) ? row.totp_recovery_hashes : [];
    if (cleanCode.length === 8 && hashes.length > 0) {
      const candidateHex = hmac(`backup:${cleanCode}`).toString("hex");
      const matchIdx = hashes.findIndex((h) => {
        const a = Buffer.from(h);
        const b = Buffer.from(candidateHex);
        return a.length === b.length && timingSafeEqual(a, b);
      });
      if (matchIdx >= 0) {
        usedBackup = true;
        updatedHashes = hashes.filter((_, idx) => idx !== matchIdx);
      }
    }
  }

  if (!totpCheck.valid && !usedBackup) {
    await pool.query(`INSERT INTO login_attempts (identifier, ip, success) VALUES ($1, $2, false)`, [key, ip]);
    await sendAdminDiscordAlert({
      title: "Failed Admin 2FA Verification",
      description: "An invalid 2FA code was entered after password verification.",
      severity: "warn",
      fields: [
        { name: "Email", value: row.email, inline: true },
        { name: "IP", value: ip ?? "local", inline: true },
      ],
    });
    return { status: "invalid" };
  }

  if (totpCheck.valid && totpCheck.matchedStep !== undefined) {
    await pool.query(`UPDATE admin_users SET totp_last_step = $2 WHERE id = $1`, [row.id, totpCheck.matchedStep]);
  } else if (usedBackup && updatedHashes) {
    await pool.query(`UPDATE admin_users SET totp_recovery_hashes = $2::jsonb WHERE id = $1`, [
      row.id,
      JSON.stringify(updatedHashes),
    ]);
  }

  jar.set("asid_2fa", "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/api/admin",
    secure: isSecureRequest(req),
    maxAge: 0,
  });

  const admin: Admin = { id: row.id, email: row.email, role: row.role };
  await issueAdminSession(admin, req, "admin/login-2fa", { email: admin.email, usedBackup });
  await sendAdminDiscordAlert({
    title: "Admin Panel Unlocked (2FA Verified)",
    description: usedBackup
      ? "Administrator signed in using a one-time 2FA backup recovery code."
      : "Administrator signed in and passed 2FA authenticator verification.",
    severity: usedBackup ? "warn" : "info",
    fields: [
      { name: "Email", value: admin.email, inline: true },
      { name: "IP", value: ip ?? "local", inline: true },
    ],
  });
  return { status: "authenticated", admin };
}

export async function getAdmin(): Promise<Admin | null> {
  await ensureAdminSecuritySchema();
  const token = (await cookies()).get("asid")?.value;
  if (!token) return null;
  const { rows } = await pool.query(
    `SELECT a.id, a.email, a.role
       FROM admin_sessions s
       JOIN admin_users a ON a.id = s.admin_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND a.active = true AND lower(a.email) = $2`,
    [sha256(token), ALLOWED_ADMIN_EMAIL]
  );
  return (rows[0] as Admin | undefined) ?? null;
}

export async function refreshAdminSession(req: Request): Promise<void> {
  await ensureAdminSecuritySchema();
  const jar = await cookies();
  const token = jar.get("asid")?.value;
  if (!token) return;
  const hash = sha256(token);
  const { rows } = await pool.query(
    `SELECT s.expires_at
       FROM admin_sessions s
       JOIN admin_users a ON a.id = s.admin_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND a.active = true AND lower(a.email) = $2`,
    [hash, ALLOWED_ADMIN_EMAIL]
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
