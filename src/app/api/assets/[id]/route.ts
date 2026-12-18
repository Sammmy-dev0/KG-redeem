import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { getAdmin } from "@/lib/admin";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return new NextResponse("Not found", { status: 404 });

  const {
    rows: [asset],
  } = await pool.query(
    `SELECT a.mime_type, a.data,
            COALESCE(t1.user_id, t2.user_id) AS ticket_owner_id,
            sma.filename
       FROM uploaded_assets a
       LEFT JOIN support_message_attachments sma ON sma.asset_id = a.id
       LEFT JOIN support_messages sm1 ON sm1.id = sma.message_id
       LEFT JOIN support_tickets t1 ON t1.id = sm1.ticket_id
       LEFT JOIN support_messages sm2 ON sm2.attachment_id = a.id
       LEFT JOIN support_tickets t2 ON t2.id = sm2.ticket_id
      WHERE a.id = $1
      LIMIT 1`,
    [id.data]
  );
  if (!asset) return new NextResponse("Not found", { status: 404 });

  // Support attachments are private to the ticket owner and admins.
  if (asset.ticket_owner_id) {
    const admin = await getAdmin();
    if (!admin) {
      const user = await getSessionUser();
      if (!user || user.id !== asset.ticket_owner_id) {
        return new NextResponse("Forbidden", { status: 403 });
      }
    }
    return new NextResponse(new Uint8Array(asset.data), {
      headers: {
        "Content-Type": asset.mime_type,
        ...(asset.filename ? { "Content-Disposition": `inline; filename="${asset.filename.replace(/"/g, "")}"` } : {}),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  return new NextResponse(new Uint8Array(asset.data), {
    headers: {
      "Content-Type": asset.mime_type,
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
