import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { formatKeyCode } from "@/lib/crypto";
import { replacementsStatus } from "@/lib/replace";

/** Card metadata only. Encrypted credentials are never exposed in list responses. */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const hintTz = req.headers.get("x-timezone") || new URL(req.url).searchParams.get("tz");

  const [{ rows }, repStatus] = await Promise.all([
    pool.query(
      `SELECT o.id, o.created_at, o.delivery_status, p.name, p.description, p.category, p.logo_url,
              p.transferable, p.transfer_rules, p.daily_replacement_limit,
              i.status AS account_status, i.expires_at,
              (SELECT rk.code
                 FROM redemptions r
                 JOIN redeem_keys rk ON rk.id = r.key_id
                WHERE r.order_id = o.id
                LIMIT 1) AS redeemed_key
         FROM orders o
         JOIN products p ON p.id = o.product_id
         LEFT JOIN inventory i ON i.id = o.inventory_id
        WHERE o.user_id = $1
        ORDER BY o.created_at DESC`,
      [user.id]
    ),
    replacementsStatus(user.id, hintTz),
  ]);

  const items = rows.map((row) => ({
    ...row,
    redeemed_key: row.redeemed_key ? formatKeyCode(row.redeemed_key) : null,
  }));

  return NextResponse.json(
    {
      items,
      remainingChanges: repStatus.remaining,
      dailyLimit: repStatus.dailyLimit,
      resetsAt: repStatus.resetsAt,
      timezone: repStatus.timezone,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
