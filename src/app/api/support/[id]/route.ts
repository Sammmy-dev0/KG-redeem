import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser, sameOrigin } from "@/lib/auth";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const {
    rows: [ticket],
  } = await pool.query(
    `SELECT t.id, t.subject, t.body, t.category, t.status, t.created_at, t.updated_at, p.name AS product_name
       FROM support_tickets t
       LEFT JOIN products p ON p.id = t.product_id
      WHERE t.id = $1 AND t.user_id = $2`,
    [id.data, user.id]
  );
  if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { rows: messages } = await pool.query(
    `SELECT id, sender_type, body, attachment_id, created_at
       FROM support_messages
      WHERE ticket_id = $1
      ORDER BY created_at ASC`,
    [id.data]
  );

  return NextResponse.json({ ticket, messages }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const parsed = z
    .object({
      body: z.string().min(1).max(4000),
      screenshotDataUrl: z.string().max(3_200_000).optional().nullable(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Message cannot be empty" }, { status: 400 });

  const {
    rows: [ticket],
  } = await pool.query(`SELECT id, subject, status FROM support_tickets WHERE id = $1 AND user_id = $2`, [
    id.data,
    user.id,
  ]);
  if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });

  let assetId: string | null = null;
  if (parsed.data.screenshotDataUrl) {
    const m = parsed.data.screenshotDataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return NextResponse.json({ error: "Invalid image format" }, { status: 400 });
    const buf = Buffer.from(m[2], "base64");
    if (buf.length > 2 * 1024 * 1024) return NextResponse.json({ error: "Image must be under 2 MB" }, { status: 400 });
    const {
      rows: [a],
    } = await pool.query(`INSERT INTO uploaded_assets (mime_type, data) VALUES ($1, $2) RETURNING id`, [m[1], buf]);
    assetId = a.id;
  }

  await pool.query(
    `INSERT INTO support_messages (ticket_id, sender_type, sender_id, body, attachment_id)
     VALUES ($1, 'customer', $2, $3, $4)`,
    [id.data, user.id, parsed.data.body.trim(), assetId]
  );
  await pool.query(`UPDATE support_tickets SET status = 'open', updated_at = now() WHERE id = $1`, [id.data]);
  await pool.query(
    `INSERT INTO notifications (audience, title, body) VALUES ('admin', 'Support reply', $1)`,
    [`${user.username} replied on ticket: ${ticket.subject}`]
  );

  return NextResponse.json({ ok: true });
}
