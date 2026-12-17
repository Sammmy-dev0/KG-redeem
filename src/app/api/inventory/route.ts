import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { DAILY_LIMIT, replacementsLeft } from "@/lib/replace";

/** Card metadata only. Encrypted credentials are never exposed in list responses. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const { rows } = await pool.query(
    `SELECT o.id, o.created_at, o.delivery_status, p.name, p.description, p.category, p.logo_url,
            p.transferable, p.transfer_rules, p.daily_replacement_limit,
            i.status AS account_status, i.expires_at
       FROM orders o
       JOIN products p ON p.id = o.product_id
       LEFT JOIN inventory i ON i.id = o.inventory_id
      WHERE o.user_id = $1
      ORDER BY o.created_at DESC`,
    [user.id]
  );

  const remaining = await replacementsLeft(user.id);

  return NextResponse.json(
    { items: rows, remainingChanges: remaining, dailyLimit: DAILY_LIMIT },
    { headers: { "Cache-Control": "no-store" } }
  );
}
