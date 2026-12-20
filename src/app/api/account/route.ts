import { NextResponse } from "next/server";
import argon2 from "argon2";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { pool } from "@/lib/db";
import {
  getSessionUser,
  sameOrigin,
  clientIp,
  createSession,
  endAllSessions,
  ensureCustomer2faSchema,
} from "@/lib/auth";
import { hmac, normalizeCode, newRecoveryCode, formatRecoveryCode } from "@/lib/crypto";

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("change-password"),
    proof: z.string().min(1).max(128),
    newPassword: z.string().min(10, "New password must be at least 10 characters").max(128),
  }),
  z.object({
    action: z.literal("regenerate-recovery"),
    password: z.string().min(1).max(128),
  }),
  z.object({
    action: z.literal("revoke-session"),
    sessionId: z.string().regex(/^[0-9a-f]{64}$/i),
  }),
  z.object({
    action: z.literal("revoke-other-sessions"),
  }),
]);

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
  await ensureCustomer2faSchema();
  const [{ rows }, { rows: uRows }] = await Promise.all([
    pool.query(
      `SELECT encode(token_hash, 'hex') AS id, ip::text AS ip, user_agent, created_at, expires_at
         FROM sessions
        WHERE user_id = $1 AND expires_at > now()
        ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(`SELECT totp_enabled FROM users WHERE id = $1`, [user.id]),
  ]);
  return NextResponse.json(
    {
      totpEnabled: Boolean(uRows[0]?.totp_enabled),
      sessions: rows.map((r) => ({ ...r, current: r.id === user.session_id })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
  const b = schema.safeParse(await req.json().catch(() => null));
  if (!b.success) return NextResponse.json({ error: b.error.issues[0].message }, { status: 400 });

  if (b.data.action === "revoke-session") {
    await pool.query(`DELETE FROM sessions WHERE user_id = $1 AND encode(token_hash, 'hex') = $2`, [
      user.id,
      b.data.sessionId,
    ]);
    return NextResponse.json({ ok: true });
  }

  if (b.data.action === "revoke-other-sessions") {
    await pool.query(`DELETE FROM sessions WHERE user_id = $1 AND encode(token_hash, 'hex') <> $2`, [
      user.id,
      user.session_id,
    ]);
    return NextResponse.json({ ok: true });
  }

  const key = `acct:${user.id}`;
  const {
    rows: [c],
  } = await pool.query(
    `SELECT count(*)::int AS n FROM login_attempts
      WHERE identifier = $1 AND NOT success AND created_at > now() - interval '15 minutes'`,
    [key]
  );
  if (c.n >= 5) {
    return NextResponse.json({ error: "Too many failed attempts. Try again in 15 minutes." }, { status: 429 });
  }

  const {
    rows: [u],
  } = await pool.query(`SELECT password_hash, recovery_code_hash FROM users WHERE id = $1`, [user.id]);
  const given = b.data.action === "change-password" ? b.data.proof : b.data.password;
  const norm = normalizeCode(given);
  const usedCode =
    b.data.action === "change-password" &&
    /^[A-Z0-9]{24}$/.test(norm) &&
    timingSafeEqual(hmac(norm), u.recovery_code_hash);

  if (!usedCode && !(await argon2.verify(u.password_hash, given).catch(() => false))) {
    await pool.query(`INSERT INTO login_attempts (identifier, ip, success) VALUES ($1,$2,false)`, [
      key,
      clientIp(req),
    ]);
    return NextResponse.json({ error: "That password or recovery code is incorrect." }, { status: 403 });
  }

  if (b.data.action === "regenerate-recovery") {
    const next = newRecoveryCode();
    await pool.query(`UPDATE users SET recovery_code_hash = $2 WHERE id = $1`, [user.id, hmac(next)]);
    return NextResponse.json({ recoveryCode: formatRecoveryCode(next) });
  }

  const fresh = usedCode ? newRecoveryCode() : null;
  await pool.query(
    `UPDATE users SET password_hash = $2, recovery_code_hash = COALESCE($3, recovery_code_hash) WHERE id = $1`,
    [user.id, await argon2.hash(b.data.newPassword, { type: argon2.argon2id }), fresh ? hmac(fresh) : null]
  );
  await endAllSessions(user.id);
  await createSession(user.id, true, req);
  return NextResponse.json({ ok: true, ...(fresh && { recoveryCode: formatRecoveryCode(fresh) }) });
}
