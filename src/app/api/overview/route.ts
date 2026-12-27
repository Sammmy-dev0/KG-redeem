import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { replacementsStatus } from "@/lib/replace";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const hintTz = req.headers.get("x-timezone") || new URL(req.url).searchParams.get("tz");

  const [
    {
      rows: [stats],
    },
    { rows: recentTransactions },
    { rows: accounts },
    repStatus,
  ] = await Promise.all([
    pool.query(
      `SELECT
         (SELECT count(*)::int FROM orders WHERE user_id = $1) AS total_redeemed,
         (SELECT count(*)::int FROM orders o JOIN inventory i ON i.id = o.inventory_id WHERE o.user_id = $1 AND i.status = 'assigned') AS active_products,
         (SELECT count(*)::int FROM notifications WHERE audience = 'customer' AND user_id = $1 AND read_at IS NULL) AS unread_notifications`,
      [user.id]
    ),
    pool.query(
      `SELECT o.id, o.created_at, o.delivery_status, p.name AS product_name
         FROM orders o
         JOIN products p ON p.id = o.product_id
        WHERE o.user_id = $1
        ORDER BY o.created_at DESC
        LIMIT 5`,
      [user.id]
    ),
    pool.query(
      `SELECT p.id AS product_id,
              p.name,
              p.category,
              p.logo_url,
              count(o.id)::int AS count,
              count(*) FILTER (WHERE i.status = 'assigned')::int AS active_count
         FROM orders o
         JOIN products p ON p.id = o.product_id
         LEFT JOIN inventory i ON i.id = o.inventory_id
        WHERE o.user_id = $1
        GROUP BY p.id, p.name, p.category, p.logo_url
        ORDER BY max(o.created_at) DESC`,
      [user.id]
    ),
    replacementsStatus(user.id, hintTz),
  ]);

  return NextResponse.json(
    {
      totalRedeemed: stats.total_redeemed,
      activeProducts: stats.active_products,
      unreadNotifications: stats.unread_notifications,
      remainingChanges: repStatus.remaining,
      dailyLimit: repStatus.dailyLimit,
      resetsAt: repStatus.resetsAt,
      timezone: repStatus.timezone,
      recentTransactions,
      accounts,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
