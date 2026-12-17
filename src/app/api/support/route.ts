import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser, sameOrigin } from "@/lib/auth";

const ALLOWED_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function parseDataUrl(dataUrl?: string | null) {
  if (!dataUrl) return null;
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m || !ALLOWED_MIMES.has(m[1])) {
    throw new Error("Screenshot must be a PNG, JPEG, or WebP image.");
  }
  const buf = Buffer.from(m[2], "base64");
  if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) {
    throw new Error("Screenshot must be under 2 MB.");
  }
  return { mime: m[1], data: buf };
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const { rows: tickets } = await pool.query(
    `SELECT t.id, t.subject, t.body, t.category, t.status, t.created_at, t.updated_at,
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
  category: z.string().min(1).max(60).default("General"),
  subject: z.string().min(3, "Subject needs at least 3 characters").max(160),
  body: z.string().min(10, "Please describe your issue (at least 10 characters)").max(4000),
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

  let img: { mime: string; data: Buffer } | null = null;
  try {
    img = parseDataUrl(parsed.data.screenshotDataUrl);
  } catch (e: unknown) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }

  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    let assetId: string | null = null;
    if (img) {
      const {
        rows: [a],
      } = await db.query(`INSERT INTO uploaded_assets (mime_type, data) VALUES ($1, $2) RETURNING id`, [
        img.mime,
        img.data,
      ]);
      assetId = a.id;
    }

    const {
      rows: [t],
    } = await db.query(
      `INSERT INTO support_tickets (user_id, product_id, subject, body, category)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [user.id, parsed.data.productId || null, parsed.data.subject.trim(), parsed.data.body.trim(), parsed.data.category]
    );

    await db.query(
      `INSERT INTO support_messages (ticket_id, sender_type, sender_id, body, attachment_id)
       VALUES ($1, 'customer', $2, $3, $4)`,
      [t.id, user.id, parsed.data.body.trim(), assetId]
    );

    await db.query(
      `INSERT INTO notifications (audience, title, body) VALUES ('admin', 'New support ticket', $1)`,
      [`${user.username} opened ticket: ${parsed.data.subject.trim()}`]
    );

    await db.query("COMMIT");
    return NextResponse.json({ id: t.id }, { status: 201 });
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
