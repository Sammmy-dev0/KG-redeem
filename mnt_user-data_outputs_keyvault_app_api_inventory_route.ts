import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

/** Card metadata only. Credentials are never included here. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
  const { rows } = await pool.query(
    `SELECT o.id, o.created_at, o.delivery_status, p.name, p.description, p.logo_url, i.status AS account_status
       FROM orders o JOIN products p ON p.id = o.product_id LEFT JOIN inventory i ON i.id = o.inventory_id
      WHERE o.user_id = $1 ORDER BY o.created_at DESC`, [user.id]);
  return NextResponse.json({ items: rows }, { headers: { "Cache-Control": "no-store" } });
}
