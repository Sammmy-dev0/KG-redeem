import argon2 from "argon2";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { cookies } from "next/headers";
import { z } from "zod";
import { pool } from "./db";
import { requestMemo } from "./cache";
import { decrypt, hmac, sha256, newRecoveryCode, normalizeCode } from "./crypto";
import { verifyTotpCode } from "./totp";

export const signupSchema = z
  .object({
    username: z.string().regex(/^[A-Za-z0-9_.-]{3,24}$/, "3-24 characters: letters, numbers, . _ -"),
    email: z.string().email("Enter a valid email address").max(254),
    password: z.string().min(10, "Password must be at least 10 characters").max(128),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const SESSION_TTL_PERSISTENT = 30 * 86400;
export const SESSION_TTL_STANDARD = 15 * 86400;

let sessionSchemaPromise: Promise<void> | null = null;
function ensureSessionSchema() {
  if (!sessionSchemaPromise) {
    sessionSchemaPromise = pool
      .query(`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ttl_seconds int NOT NULL DEFAULT 2592000`)
      .then(() => undefined)
      .catch((err) => {
        sessionSchemaPromise = null;
        throw err;
      });
  }
  return sessionSchemaPromise;
}

export function isSecureRequest(req: Request): boolean {
  return Boolean(
    process.env.APP_URL?.startsWith("https://") ||
      req.headers.get("x-forwarded-proto") === "https" ||
      req.url.startsWith("https://")
  );
}

export function shouldRefreshSession(
  expiresAt: Date | string,
  ttlSeconds = SESSION_TTL_PERSISTENT,
  now = new Date()
): boolean {
  const remainingSec = (new Date(expiresAt).getTime() - now.getTime()) / 1000;
  if (remainingSec <= 0) return false;
  const threshold = Math.max(86400, ttlSeconds - 86400);
  return remainingSec < threshold;
}

export const loginSchema = z.discriminatedUnion("method", [
  z.object({
    method: z.literal("password"),
    identifier: z.string().min(3).max(254),
    password: z.string().min(1).max(128),
    remember: z.boolean().default(true),
  }),
  z.object({
    method: z.literal("recovery"),
    recoveryCode: z.string().min(24).max(40),
    remember: z.boolean().default(true),
  }),
]);

let dummyHashPromise: Promise<string> | null = null;
function getDummyHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2.hash("dummy-password-for-timing", { type: argon2.argon2id });
  }
  return dummyHashPromise;
}

/** CSRF defence: SameSite=Lax cookie + Origin must match APP_URL or request Host on every mutating route. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const allowed = new Set<string>();
  if (process.env.APP_URL) {
    try {
      allowed.add(new URL(process.env.APP_URL).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (host) {
    const proto =
      req.headers.get("x-forwarded-proto") ||
      (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    allowed.add(`${proto}://${host}`);
  }
  return allowed.has(origin);
}

export function clientIp(req: Request): string | null {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return ip && isIP(ip) ? ip : null;
}

export async function registerUser(d: z.infer<typeof signupSchema>) {
  const recoveryCode = newRecoveryCode();
  const passwordHash = await argon2.hash(d.password, { type: argon2.argon2id });
  const { rows } = await pool.query(
    `INSERT INTO users (username, email, password_hash, recovery_code_hash)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [d.username.trim(), d.email.trim(), passwordHash, hmac(recoveryCode)]
  );
  return { userId: rows[0].id as string, recoveryCode };
}

type AuthResult =
  | { userId: string; viaRecovery: boolean }
  | { error: "invalid" | "locked" | "suspended" };

export async function authenticate(input: z.infer<typeof loginSchema>, ip: string | null): Promise<AuthResult> {
  const key = input.method === "password" ? input.identifier.trim().toLowerCase() : `recovery:${ip ?? "unknown"}`;

  const {
    rows: [counts],
  } = await pool.query(
    `SELECT count(*) FILTER (WHERE identifier = $1)::int AS by_id,
            count(*) FILTER (WHERE ip = $2 AND $2 IS NOT NULL)::int AS by_ip
       FROM login_attempts
      WHERE NOT success AND created_at > now() - interval '15 minutes'`,
    [key, ip]
  );
  if (counts.by_id >= 5 || counts.by_ip >= 30) return { error: "locked" };

  let user: { id: string; status: string } | undefined;
  if (input.method === "password") {
    const identifier = input.identifier.trim();
    const col = identifier.includes("@") ? "email" : "username";
    const row = (
      await pool.query(`SELECT id, status, password_hash FROM users WHERE ${col} = $1`, [identifier])
    ).rows[0];
    const ok = await argon2
      .verify(row?.password_hash ?? (await getDummyHash()), input.password)
      .catch(() => false);
    if (row && ok) user = row;
  } else {
    const normalized = normalizeCode(input.recoveryCode);
    if (/^[A-Z0-9]{24}$/.test(normalized)) {
      user = (
        await pool.query(`SELECT id, status FROM users WHERE recovery_code_hash = $1`, [hmac(normalized)])
      ).rows[0];
    }
  }

  await pool.query(`INSERT INTO login_attempts (identifier, ip, success) VALUES ($1, $2, $3)`, [
    key,
    ip,
    Boolean(user),
  ]);
  if (!user) return { error: "invalid" };
  if (user.status !== "active") return { error: "suspended" };

  await pool.query(`UPDATE users SET last_login_at = now() WHERE id = $1`, [user.id]);
  return { userId: user.id, viaRecovery: input.method === "recovery" };
}

export async function createSession(userId: string, remember: boolean, req: Request) {
  await ensureSessionSchema();
  const token = randomBytes(32).toString("base64url");
  const ttl = remember ? SESSION_TTL_PERSISTENT : SESSION_TTL_STANDARD;
  await pool.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at, ttl_seconds, ip, user_agent)
     VALUES ($1, $2, now() + make_interval(secs => $3), $3, $4, $5)`,
    [sha256(token), userId, ttl, clientIp(req), req.headers.get("user-agent")]
  );
  const jar = await cookies();
  jar.set("sid", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSecureRequest(req),
    maxAge: ttl,
  });
}

/** Sliding session refresh: extends DB expiry and persistent cookie maxAge once per 24h while active. */
export async function refreshCustomerSession(req: Request): Promise<{ valid: boolean; refreshed: boolean }> {
  const jar = await cookies();
  const token = jar.get("sid")?.value;
  if (!token) return { valid: false, refreshed: false };

  const hash = sha256(token);
  const selectSql = `SELECT s.expires_at, s.ttl_seconds
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.status = 'active'`;
  let rows;
  try {
    ({ rows } = await pool.query(selectSql, [hash]));
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "42703") {
      await ensureSessionSchema();
      ({ rows } = await pool.query(selectSql, [hash]));
    } else {
      throw err;
    }
  }
  const row = rows[0] as { expires_at: Date; ttl_seconds: number } | undefined;
  if (!row) return { valid: false, refreshed: false };

  const ttl = Math.max(SESSION_TTL_STANDARD, Math.min(SESSION_TTL_PERSISTENT, row.ttl_seconds || SESSION_TTL_PERSISTENT));
  if (!shouldRefreshSession(row.expires_at, ttl)) {
    return { valid: true, refreshed: false };
  }

  await pool.query(
    `UPDATE sessions SET expires_at = now() + make_interval(secs => $2) WHERE token_hash = $1`,
    [hash, ttl]
  );
  jar.set("sid", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSecureRequest(req),
    maxAge: ttl,
  });
  return { valid: true, refreshed: true };
}

export const getSessionUser = requestMemo(async () => {
  const token = (await cookies()).get("sid")?.value;
  if (!token) return null;
  const hash = sha256(token);
  const { rows } = await pool.query(
    `SELECT u.id, u.username, u.email, encode(s.token_hash, 'hex') AS session_id
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.status = 'active'`,
    [hash]
  );
  return (rows[0] as { id: string; username: string; email: string; session_id: string } | undefined) ?? null;
});

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get("sid")?.value;
  if (token) {
    await pool.query(`DELETE FROM sessions WHERE token_hash = $1`, [sha256(token)]);
  }
  jar.delete("sid");
}

export const endAllSessions = (userId: string) => pool.query(`DELETE FROM sessions WHERE user_id = $1`, [userId]);

let customer2faPromise: Promise<void> | null = null;
export function ensureCustomer2faSchema() {
  if (!customer2faPromise) {
    customer2faPromise = pool
      .query(
        `ALTER TABLE users
           ADD COLUMN IF NOT EXISTS totp_secret_enc bytea,
           ADD COLUMN IF NOT EXISTS totp_pending_enc bytea,
           ADD COLUMN IF NOT EXISTS totp_enabled boolean NOT NULL DEFAULT false,
           ADD COLUMN IF NOT EXISTS totp_last_step bigint`
      )
      .then(() => undefined)
      .catch((err) => {
        customer2faPromise = null;
        throw err;
      });
  }
  return customer2faPromise;
}

export async function userHas2fa(userId: string): Promise<boolean> {
  const sql = `SELECT totp_enabled, totp_secret_enc FROM users WHERE id = $1 LIMIT 1`;
  try {
    const { rows } = await pool.query(sql, [userId]);
    return Boolean(rows[0]?.totp_enabled && rows[0]?.totp_secret_enc);
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "42703") {
      await ensureCustomer2faSchema();
      const { rows } = await pool.query(sql, [userId]);
      return Boolean(rows[0]?.totp_enabled && rows[0]?.totp_secret_enc);
    }
    throw err;
  }
}

function signUser2faChallenge(userId: string, remember: boolean, expMs: number, nonce: string): string {
  const payload = Buffer.from(JSON.stringify({ userId, remember, expMs, nonce })).toString("base64url");
  const sig = hmac(`user2fa:${payload}`).toString("base64url");
  return `${payload}.${sig}`;
}

function verifyUser2faChallengeToken(cookieVal: string): { userId: string; remember: boolean } | null {
  const dot = cookieVal.indexOf(".");
  if (dot <= 0) return null;
  const payload = cookieVal.slice(0, dot);
  const sig = cookieVal.slice(dot + 1);
  const expected = hmac(`user2fa:${payload}`).toString("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      userId?: string;
      remember?: boolean;
      expMs?: number;
    };
    if (!parsed.userId || !parsed.expMs || parsed.expMs < Date.now()) return null;
    return { userId: parsed.userId, remember: Boolean(parsed.remember) };
  } catch {
    return null;
  }
}

export async function issueUser2faChallenge(userId: string, remember: boolean, req: Request) {
  const jar = await cookies();
  const token = signUser2faChallenge(userId, remember, Date.now() + 5 * 60 * 1000, randomBytes(12).toString("hex"));
  jar.set("sid_2fa", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/api/auth",
    secure: isSecureRequest(req),
    maxAge: 300,
  });
}

export async function verifyUser2faChallenge(
  code: string,
  req: Request
): Promise<"ok" | "expired" | "locked" | "invalid"> {
  await ensureCustomer2faSchema();
  const jar = await cookies();
  const raw = jar.get("sid_2fa")?.value;
  const parsed = raw ? verifyUser2faChallengeToken(raw) : null;
  if (!parsed) return "expired";

  const ip = clientIp(req);
  const key = `user:2fa:${parsed.userId}`;
  const {
    rows: [counts],
  } = await pool.query(
    `SELECT count(*) FILTER (WHERE identifier = $1)::int AS by_id,
            count(*) FILTER (WHERE ip = $2 AND $2 IS NOT NULL)::int AS by_ip
       FROM login_attempts
      WHERE NOT success AND created_at > now() - interval '15 minutes'`,
    [key, ip]
  );
  if (counts.by_id >= 5 || counts.by_ip >= 30) return "locked";

  const { rows } = await pool.query(
    `SELECT id, status, totp_enabled, totp_secret_enc, totp_last_step
       FROM users
      WHERE id = $1 AND status = 'active' AND totp_enabled = true
      LIMIT 1`,
    [parsed.userId]
  );
  const u = rows[0] as
    | {
        id: string;
        status: string;
        totp_enabled: boolean;
        totp_secret_enc: Buffer | null;
        totp_last_step: string | number | null;
      }
    | undefined;
  if (!u || !u.totp_secret_enc) return "expired";

  const secret = decrypt(u.totp_secret_enc);
  const lastStep = u.totp_last_step !== null ? Number(u.totp_last_step) : null;
  const res = verifyTotpCode(secret, code, Date.now(), 1, lastStep);

  if (!res.valid) {
    await pool.query(`INSERT INTO login_attempts (identifier, ip, success) VALUES ($1, $2, false)`, [key, ip]);
    return "invalid";
  }

  if (res.matchedStep !== undefined) {
    await pool.query(`UPDATE users SET totp_last_step = $2, last_login_at = now() WHERE id = $1`, [
      u.id,
      res.matchedStep,
    ]);
  }
  jar.set("sid_2fa", "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/api/auth",
    secure: isSecureRequest(req),
    maxAge: 0,
  });
  await createSession(u.id, parsed.remember, req);
  return "ok";
}
