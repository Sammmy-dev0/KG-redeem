import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser, sameOrigin, clientIp } from "@/lib/auth";
import { redeemKey, type RedeemError } from "@/lib/redeem";

const MESSAGES: Record<RedeemError, [string, number]> = {
  invalid: ["Invalid key. Check the characters and try again.", 404],
  already_redeemed: ["Key already redeemed.", 409],
  expired: ["Key expired.", 410],
  disabled: ["This key is disabled. Contact support.", 403],
  out_of_stock: ["Product temporarily out of stock. Your key was not used; try again later.", 503],
};

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const body = z.object({ code: z.string().min(1).max(60) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Enter a redeem key" }, { status: 400 });

  const id = `redeem:${user.id}`;
  const {
    rows: [c],
  } = await pool.query(
    `SELECT count(*)::int AS n FROM login_attempts
      WHERE identifier = $1 AND NOT success AND created_at > now() - interval '10 minutes'`,
    [id]
  );
  if (c.n >= 10) {
    return NextResponse.json({ error: "Too many failed attempts. Try again in a few minutes." }, { status: 429 });
  }

  const r = await redeemKey(user.id, body.data.code);
  if ("error" in r) {
    if (r.error !== "out_of_stock") {
      await pool.query(`INSERT INTO login_attempts (identifier, ip, success) VALUES ($1,$2,false)`, [
        id,
        clientIp(req),
      ]);
    }
    const [error, status] = MESSAGES[r.error];
    return NextResponse.json({ error, code: r.error }, { status });
  }

  return NextResponse.json({ ok: true, orderId: r.orderId, productName: r.productName });
}
