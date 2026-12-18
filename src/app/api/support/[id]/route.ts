import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser, sameOrigin } from "@/lib/auth";
import {
  attachmentInputSchema,
  CLOSED_TICKET_MESSAGE,
  fetchTicketMessages,
  MAX_ATTACHMENTS_PER_MSG,
  parseAttachmentsInput,
  saveMessageAttachments,
} from "@/lib/support";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const {
    rows: [ticket],
  } = await pool.query(
    `SELECT t.id, t.ticket_code, t.subject, t.body, t.category, t.status, t.created_at, t.updated_at, p.name AS product_name
       FROM support_tickets t
       LEFT JOIN products p ON p.id = t.product_id
      WHERE t.id = $1 AND t.user_id = $2`,
    [id.data, user.id]
  );
  if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const messages = await fetchTicketMessages(pool, id.data);

  return NextResponse.json({ ticket, messages }, { headers: { "Cache-Control": "no-store" } });
}

const replySchema = z.object({
  body: z.string().trim().max(4000).optional().default(""),
  attachments: z.array(attachmentInputSchema).max(MAX_ATTACHMENTS_PER_MSG).optional(),
  screenshotDataUrl: z.string().max(3_200_000).optional().nullable(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const parsed = replySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });

  let files;
  try {
    files = parseAttachmentsInput(parsed.data.attachments, parsed.data.screenshotDataUrl);
  } catch (e: unknown) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }

  if (!parsed.data.body && files.length === 0) {
    return NextResponse.json({ error: "Message or attachment is required" }, { status: 400 });
  }

  const {
    rows: [ticket],
  } = await pool.query(`SELECT id, ticket_code, subject, status FROM support_tickets WHERE id = $1 AND user_id = $2`, [
    id.data,
    user.id,
  ]);
  if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Customers cannot reopen or reply after a ticket is closed.
  if (ticket.status === "closed") {
    return NextResponse.json({ error: CLOSED_TICKET_MESSAGE }, { status: 403 });
  }

  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const {
      rows: [msg],
    } = await db.query(
      `INSERT INTO support_messages (ticket_id, sender_type, sender_id, author_name, body)
       VALUES ($1, 'customer', $2, $3, $4)
       RETURNING id`,
      [id.data, user.id, user.username, parsed.data.body || "(Attachment)"]
    );

    if (files.length > 0) {
      await saveMessageAttachments(db, msg.id, files);
    }

    await db.query(`UPDATE support_tickets SET status = 'open', updated_at = now() WHERE id = $1`, [id.data]);
    await db.query(
      `INSERT INTO notifications (audience, title, body) VALUES ('admin', 'Support reply', $1)`,
      [`${user.username} replied on #${ticket.ticket_code}: ${ticket.subject}`]
    );
    await db.query("COMMIT");
    return NextResponse.json({ ok: true });
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
