import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const { rows } = await pool.query(
    `SELECT o.id, o.created_at, o.delivery_status, p.name, p.category,
            (SELECT right(k.code, 4) FROM redemptions r JOIN redeem_keys k ON k.id = r.key_id WHERE r.order_id = o.id LIMIT 1) AS key_tail,
            (SELECT count(*)::int FROM account_replacements a WHERE a.order_id = o.id) AS replacements,
            (SELECT json_agg(json_build_object('created_at', a.created_at, 'reason', a.reason) ORDER BY a.created_at DESC)
               FROM account_replacements a WHERE a.order_id = o.id) AS replacement_history
       FROM orders o
       JOIN products p ON p.id = o.product_id
      WHERE o.user_id = $1
      ORDER BY o.created_at DESC`,
    [user.id]
  );

  return NextResponse.json({ orders: rows }, { headers: { "Cache-Control": "no-store" } });
}
