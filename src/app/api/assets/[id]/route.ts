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
    `SELECT a.mime_type, a.data, t.user_id AS ticket_owner_id
       FROM uploaded_assets a
       LEFT JOIN support_messages sm ON sm.attachment_id = a.id
       LEFT JOIN support_tickets t ON t.id = sm.ticket_id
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
