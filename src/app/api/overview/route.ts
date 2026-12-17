import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { DAILY_LIMIT, replacementsLeft } from "@/lib/replace";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const {
    rows: [stats],
  } = await pool.query(
    `SELECT
       (SELECT count(*)::int FROM orders WHERE user_id = $1) AS total_redeemed,
       (SELECT count(*)::int FROM orders o JOIN inventory i ON i.id = o.inventory_id WHERE o.user_id = $1 AND i.status = 'assigned') AS active_products,
       (SELECT count(*)::int FROM notifications WHERE audience = 'customer' AND user_id = $1 AND read_at IS NULL) AS unread_notifications`,
    [user.id]
  );

  const { rows: recentTransactions } = await pool.query(
    `SELECT o.id, o.created_at, o.delivery_status, p.name AS product_name
       FROM orders o
       JOIN products p ON p.id = o.product_id
      WHERE o.user_id = $1
      ORDER BY o.created_at DESC
      LIMIT 5`,
    [user.id]
  );

  const remainingChanges = await replacementsLeft(user.id);

  return NextResponse.json(
    {
      totalRedeemed: stats.total_redeemed,
      activeProducts: stats.active_products,
      unreadNotifications: stats.unread_notifications,
      remainingChanges,
      dailyLimit: DAILY_LIMIT,
      recentTransactions,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
