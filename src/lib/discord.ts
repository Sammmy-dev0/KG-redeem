import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { pool } from "./db";
import { hmac, newRecoveryCode } from "./crypto";

let schemaPromise: Promise<void> | null = null;

/** Ensure the optional Discord OAuth column exists in PostgreSQL without blocking normal startup. */
export function ensureDiscordSchema() {
  if (!schemaPromise) {
    schemaPromise = pool
      .query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS discord_id text UNIQUE`)
      .then(() => undefined)
      .catch((err) => {
        schemaPromise = null;
        throw err;
      });
  }
  return schemaPromise;
}

export function getDiscordConfig() {
  const clientId = process.env.DISCORD_CLIENT_ID?.trim();
  const clientSecret = process.env.DISCORD_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

/** Determine the canonical origin for OAuth redirect_uri matching the active deployment or request host. */
export function getRequestOrigin(req: Request): string {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (host) {
    const proto =
      req.headers.get("x-forwarded-proto") ||
      (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    return `${proto}://${host}`;
  }
  if (process.env.APP_URL) {
    try {
      return new URL(process.env.APP_URL).origin;
    } catch {
      // fall through
    }
  }
  return new URL(req.url).origin;
}

/** Normalize a Discord username so it satisfies the users.username constraint (3-24 chars: A-Za-z0-9_.-). */
export function sanitizeDiscordUsername(raw: string, suffix = ""): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_.-]+/g, "_").replace(/^[_.-]+|[_.-]+$/g, "");
  let base = cleaned.length >= 3 ? cleaned : `user_${cleaned || "kg"}`;
  if (base.length < 3) base = base.padEnd(3, "0");
  const maxBase = Math.max(3, 24 - suffix.length);
  return `${base.slice(0, maxBase)}${suffix}`;
}

export type DiscordProfile = {
  id: string;
  username: string;
  email: string;
  verified: boolean;
};

type DiscordLoginResult =
  | { userId: string }
  | { error: string };

/** Look up, link, or create a user from a verified Discord OAuth profile. */
export async function upsertDiscordUser(profile: DiscordProfile): Promise<DiscordLoginResult> {
  if (!profile.verified || !profile.email) {
    return { error: "Your Discord account must have a verified email address." };
  }

  await ensureDiscordSchema();

  const existingByDiscord = await pool.query(`SELECT id, status FROM users WHERE discord_id = $1`, [profile.id]);
  if (existingByDiscord.rows[0]) {
    const u = existingByDiscord.rows[0] as { id: string; status: string };
    if (u.status !== "active") {
      return { error: "This account is suspended. Contact support." };
    }
    await pool.query(`UPDATE users SET last_login_at = now() WHERE id = $1`, [u.id]);
    return { userId: u.id };
  }

  const email = profile.email.trim();
  const existingByEmail = await pool.query(`SELECT id, status, discord_id FROM users WHERE email = $1`, [email]);
  if (existingByEmail.rows[0]) {
    const u = existingByEmail.rows[0] as { id: string; status: string; discord_id: string | null };
    if (u.status !== "active") {
      return { error: "This account is suspended. Contact support." };
    }
    if (u.discord_id && u.discord_id !== profile.id) {
      return { error: "This email is already linked to a different Discord account." };
    }
    await pool.query(`UPDATE users SET discord_id = $1, last_login_at = now() WHERE id = $2`, [profile.id, u.id]);
    return { userId: u.id };
  }

  const recoveryCode = newRecoveryCode();
  const placeholderSecret = randomBytes(32).toString("base64url");
  const passwordHash = await argon2.hash(placeholderSecret, { type: argon2.argon2id });

  for (let attempt = 0; attempt < 6; attempt++) {
    const suffix = attempt === 0 ? "" : `_${randomBytes(2).toString("hex")}`;
    const username = sanitizeDiscordUsername(profile.username, suffix);
    try {
      const { rows } = await pool.query(
        `INSERT INTO users (username, email, password_hash, recovery_code_hash, discord_id, last_login_at)
         VALUES ($1, $2, $3, $4, $5, now())
         RETURNING id`,
        [username, email, passwordHash, hmac(recoveryCode), profile.id]
      );
      return { userId: rows[0].id as string };
    } catch (err: unknown) {
      const pgErr = err as { code?: string; constraint?: string };
      if (pgErr?.code === "23505" && String(pgErr.constraint).includes("username")) {
        continue;
      }
      throw err;
    }
  }

  return { error: "Unable to create an account right now. Please try again." };
}
