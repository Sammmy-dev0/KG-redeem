import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { cookies } from "next/headers";
import { z } from "zod";
import { pool } from "./db";
import { hmac, sha256, newRecoveryCode, normalizeCode } from "./crypto";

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

export const loginSchema = z.discriminatedUnion("method", [
  z.object({
    method: z.literal("password"),
    identifier: z.string().min(3).max(254),
    password: z.string().min(1).max(128),
    remember: z.boolean().default(false),
  }),
  z.object({
    method: z.literal("recovery"),
    recoveryCode: z.string().min(24).max(40),
    remember: z.boolean().default(false),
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
  const token = randomBytes(32).toString("base64url");
  const ttl = remember ? 30 * 86400 : 86400;
  await pool.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at, ip, user_agent)
     VALUES ($1, $2, now() + make_interval(secs => $3), $4, $5)`,
    [sha256(token), userId, ttl, clientIp(req), req.headers.get("user-agent")]
  );
  const jar = await cookies();
  const isHttps =
    process.env.APP_URL?.startsWith("https://") || req.headers.get("x-forwarded-proto") === "https";
  jar.set("sid", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isHttps,
    ...(remember ? { maxAge: ttl } : {}),
  });
}

export async function getSessionUser() {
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
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get("sid")?.value;
  if (token) {
    await pool.query(`DELETE FROM sessions WHERE token_hash = $1`, [sha256(token)]);
  }
  jar.delete("sid");
}

export const endAllSessions = (userId: string) => pool.query(`DELETE FROM sessions WHERE user_id = $1`, [userId]);
