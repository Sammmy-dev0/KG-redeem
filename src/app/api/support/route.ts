import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser, sameOrigin } from "@/lib/auth";
import {
  attachmentInputSchema,
  MAX_ATTACHMENTS_PER_MSG,
  parseAttachmentsInput,
  saveMessageAttachments,
} from "@/lib/support";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const { rows: tickets } = await pool.query(
    `SELECT t.id, t.ticket_code, t.subject, t.body, t.category, t.status, t.created_at, t.updated_at,
            p.name AS product_name
       FROM support_tickets t
       LEFT JOIN products p ON p.id = t.product_id
      WHERE t.user_id = $1
      ORDER BY t.updated_at DESC`,
    [user.id]
  );

  return NextResponse.json({ tickets }, { headers: { "Cache-Control": "no-store" } });
}

const createSchema = z.object({
  productId: z.union([z.literal(""), z.string().uuid()]).optional(),
  category: z.string().trim().min(1, "Please select an issue category").max(60),
  subject: z.string().trim().min(3, "Subject needs at least 3 characters").max(160),
  body: z.string().trim().min(10, "Please describe your issue (at least 10 characters)").max(4000),
  attachments: z.array(attachmentInputSchema).max(MAX_ATTACHMENTS_PER_MSG).optional(),
  screenshotDataUrl: z.string().max(3_200_000).optional().nullable(),
});

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  let files;
  try {
    files = parseAttachmentsInput(parsed.data.attachments, parsed.data.screenshotDataUrl);
  } catch (e: unknown) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }

  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const {
      rows: [t],
    } = await db.query(
      `INSERT INTO support_tickets (user_id, product_id, subject, body, category)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, ticket_code`,
      [user.id, parsed.data.productId || null, parsed.data.subject, parsed.data.body, parsed.data.category]
    );

    const {
      rows: [msg],
    } = await db.query(
      `INSERT INTO support_messages (ticket_id, sender_type, sender_id, author_name, body)
       VALUES ($1, 'customer', $2, $3, $4)
       RETURNING id`,
      [t.id, user.id, user.username, parsed.data.body]
    );

    if (files.length > 0) {
      await saveMessageAttachments(db, msg.id, files);
    }

    await db.query(
      `INSERT INTO notifications (audience, title, body) VALUES ('admin', 'New support ticket', $1)`,
      [`${user.username} opened #${t.ticket_code}: ${parsed.data.subject}`]
    );

    await db.query("COMMIT");
    return NextResponse.json({ id: t.id, ticketCode: t.ticket_code }, { status: 201 });
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
