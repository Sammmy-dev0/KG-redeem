import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser, sameOrigin } from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const { rows } = await pool.query(
    `SELECT id, title, body, read_at, created_at
       FROM notifications
      WHERE audience = 'customer' AND (user_id = $1 OR user_id IS NULL)
      ORDER BY created_at DESC
      LIMIT 30`,
    [user.id]
  );

  const unread = rows.filter((r) => !r.read_at).length;
  return NextResponse.json({ items: rows, unread }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  await pool.query(
    `UPDATE notifications SET read_at = now() WHERE audience = 'customer' AND user_id = $1 AND read_at IS NULL`,
    [user.id]
  );
  return NextResponse.json({ ok: true });
}
