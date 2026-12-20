import { NextResponse } from "next/server";
import argon2 from "argon2";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { pool } from "@/lib/db";
import { clientIp, ensureCustomer2faSchema, getSessionUser, sameOrigin } from "@/lib/auth";
import { decrypt, encrypt, hmac, normalizeCode } from "@/lib/crypto";
import { getSiteSettings } from "@/lib/settings";
import { buildOtpAuthUrl, generateTotpQrDataUrl, generateTotpSecret, verifyTotpCode } from "@/lib/totp";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("setup") }),
  z.object({
    action: z.literal("enable"),
    proof: z.string().min(1).max(128),
    code: z.string().min(6).max(12),
  }),
  z.object({
    action: z.literal("disable"),
    proof: z.string().min(1).max(128),
    code: z.string().max(12).optional(),
  }),
]);

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  await ensureCustomer2faSchema();
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });

  if (parsed.data.action === "setup") {
    const secret = generateTotpSecret();
    await pool.query(`UPDATE users SET totp_pending_enc = $2 WHERE id = $1`, [user.id, encrypt(secret)]);
    const settings = await getSiteSettings();
    const otpauthUrl = buildOtpAuthUrl(secret, user.email, settings.site_name);
    const qrDataUrl = await generateTotpQrDataUrl(otpauthUrl);
    return NextResponse.json({ qrDataUrl, manualKey: secret });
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
  } = await pool.query(
    `SELECT password_hash, recovery_code_hash, totp_enabled, totp_secret_enc, totp_pending_enc, totp_last_step
       FROM users WHERE id = $1`,
    [user.id]
  );

  const given = parsed.data.proof;
  const norm = normalizeCode(given);
  const usedRecoveryCode =
    /^[A-Z0-9]{24}$/.test(norm) && timingSafeEqual(hmac(norm), u.recovery_code_hash);
  const passwordOk = usedRecoveryCode || (await argon2.verify(u.password_hash, given).catch(() => false));

  if (!passwordOk) {
    await pool.query(`INSERT INTO login_attempts (identifier, ip, success) VALUES ($1, $2, false)`, [
      key,
      clientIp(req),
    ]);
    return NextResponse.json({ error: "Current password or recovery code is incorrect." }, { status: 403 });
  }

  if (parsed.data.action === "enable") {
    if (!u.totp_pending_enc) {
      return NextResponse.json({ error: "Click Set Up 2FA first to generate a QR code." }, { status: 400 });
    }
    const pendingSecret = decrypt(u.totp_pending_enc);
    const check = verifyTotpCode(pendingSecret, parsed.data.code, Date.now(), 1);
    if (!check.valid) {
      return NextResponse.json({ error: "Invalid 6-digit authenticator code." }, { status: 400 });
    }
    await pool.query(
      `UPDATE users
          SET totp_secret_enc = totp_pending_enc,
              totp_pending_enc = NULL,
              totp_enabled = true,
              totp_last_step = $2
        WHERE id = $1`,
      [user.id, check.matchedStep ?? null]
    );
    return NextResponse.json({ ok: true });
  }

  // Disable 2FA (requires authenticator code unless verified via 24-character emergency recovery code)
  if (!u.totp_enabled || !u.totp_secret_enc) {
    return NextResponse.json({ error: "2FA is not currently enabled." }, { status: 400 });
  }

  if (!usedRecoveryCode) {
    const code = parsed.data.code?.trim() || "";
    const check = verifyTotpCode(
      decrypt(u.totp_secret_enc),
      code,
      Date.now(),
      1,
      u.totp_last_step !== null ? Number(u.totp_last_step) : null
    );
    if (!check.valid) {
      return NextResponse.json({ error: "Enter a valid 6-digit authenticator code (or your 24-char recovery code)." }, { status: 403 });
    }
  }

  await pool.query(
    `UPDATE users
        SET totp_enabled = false,
            totp_secret_enc = NULL,
            totp_pending_enc = NULL,
            totp_last_step = NULL
      WHERE id = $1`,
    [user.id]
  );
  return NextResponse.json({ ok: true });
}
