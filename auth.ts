import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { cookies } from "next/headers";
import { z } from "zod";
import { pool } from "./db";
import { hmac, sha256, newRecoveryCode, normalizeCode } from "./crypto";

export const signupSchema = z.object({
  username: z.string().regex(/^[A-Za-z0-9_.-]{3,24}$/, "3-24 characters: letters, numbers, . _ -"),
  email: z.string().email().max(254),
  password: z.string().min(10, "At least 10 characters").max(128),
  confirmPassword: z.string(),
}).refine(d => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });

export const loginSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("password"), identifier: z.string().min(3).max(254), password: z.string().max(128), remember: z.boolean().default(false) }),
  z.object({ method: z.literal("recovery"), recoveryCode: z.string().min(24).max(40), remember: z.boolean().default(false) }),
]);

const DUMMY_HASH = argon2.hash("dummy-password"); // equalises timing for unknown users

/** CSRF defence: SameSite=Lax cookie + Origin must match APP_URL on every mutating route. */
export const sameOrigin = (req: Request) => req.headers.get("origin") === new URL(process.env.APP_URL!).origin;

/** Only trust x-forwarded-for if you deploy behind a proxy that sets it. */
export function clientIp(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim();
  return ip && isIP(ip) ? ip : null;
}

export async function registerUser(d: z.infer<typeof signupSchema>) {
  const recoveryCode = newRecoveryCode();
  const { rows } = await pool.query(
    `INSERT INTO users (username, email, password_hash, recovery_code_hash) VALUES ($1,$2,$3,$4) RETURNING id`,
    [d.username, d.email, await argon2.hash(d.password, { type: argon2.argon2id }), hmac(recoveryCode)]);
  return { userId: rows[0].id as string, recoveryCode };
}

type AuthResult = { userId: string; viaRecovery: boolean } | { error: "invalid" | "locked" | "suspended" };

export async function authenticate(input: z.infer<typeof loginSchema>, ip: string | null): Promise<AuthResult> {
  const key = input.method === "password" ? input.identifier.toLowerCase() : `recovery:${ip}`;

  // Login attempt protection: 5 failures per account/15 min, 30 per IP (shared NATs are common)
  const { rows: [c] } = await pool.query(
    `SELECT count(*) FILTER (WHERE identifier = $1)::int AS by_id, count(*) FILTER (WHERE ip = $2)::int AS by_ip
       FROM login_attempts WHERE NOT success AND created_at > now() - interval '15 minutes'`, [key, ip]);
  if (c.by_id >= 5 || c.by_ip >= 30) return { error: "locked" };

  let user: { id: string; status: string } | undefined;
  if (input.method === "password") {
    const col = input.identifier.includes("@") ? "email" : "username"; // fixed set, not user input
    const row = (await pool.query(`SELECT id, status, password_hash FROM users WHERE ${col} = $1`, [input.identifier])).rows[0];
    const ok = await argon2.verify(row?.password_hash ?? await DUMMY_HASH, input.password).catch(() => false);
    if (row && ok) user = row;
  } else {
    user = (await pool.query(`SELECT id, status FROM users WHERE recovery_code_hash = $1`,
      [hmac(normalizeCode(input.recoveryCode))])).rows[0];
  }

  await pool.query(`INSERT INTO login_attempts (identifier, ip, success) VALUES ($1,$2,$3)`, [key, ip, !!user]);
  if (!user) return { error: "invalid" };
  if (user.status !== "active") return { error: "suspended" };
  await pool.query(`UPDATE users SET last_login_at = now() WHERE id = $1`, [user.id]);
  return { userId: user.id, viaRecovery: input.method === "recovery" };
}

export async function createSession(userId: string, remember: boolean, req: Request) {
  const token = randomBytes(32).toString("base64url");
  const ttl = remember ? 30 * 86400 : 86400;
  await pool.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at, ip, user_agent) VALUES ($1,$2, now() + make_interval(secs => $3), $4, $5)`,
    [sha256(token), userId, ttl, clientIp(req), req.headers.get("user-agent")]);
  (await cookies()).set("sid", token, {
    httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production",
    ...(remember ? { maxAge: ttl } : {}),   // no maxAge = session cookie
  });
}

export async function getSessionUser() {
  const token = (await cookies()).get("sid")?.value;
  if (!token) return null;
  const { rows } = await pool.query(
    `SELECT u.id, u.username, u.email FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.status = 'active'`, [sha256(token)]);
  return rows[0] ?? null;
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get("sid")?.value;
  if (token) await pool.query(`DELETE FROM sessions WHERE token_hash = $1`, [sha256(token)]);
  jar.delete("sid");
}

/** For the admin "reset customer sessions" action and suspensions. */
export const endAllSessions = (userId: string) => pool.query(`DELETE FROM sessions WHERE user_id = $1`, [userId]);
