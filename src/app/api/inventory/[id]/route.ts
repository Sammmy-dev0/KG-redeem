import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { decrypt, parsePayload } from "@/lib/crypto";
import { DAILY_LIMIT, replacementsLeft } from "@/lib/replace";

/** Decrypts a single delivered inventory item strictly for the owning customer. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const {
    rows: [row],
  } = await pool.query(
    `SELECT o.id, o.delivery_status, o.created_at, p.name, p.transferable, p.transfer_rules,
            i.payload_enc, i.instructions, i.notices, i.status AS account_status, i.assigned_at, i.expires_at
       FROM orders o
       JOIN products p ON p.id = o.product_id
       JOIN inventory i ON i.id = o.inventory_id
      WHERE o.id = $1 AND o.user_id = $2`,
    [id.data, user.id]
  );
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const decrypted = decrypt(row.payload_enc);
  const credentials = parsePayload(decrypted);
  const remaining = await replacementsLeft(user.id);

  return NextResponse.json(
    {
      payload: decrypted,
      credentials,
      instructions: row.instructions,
      notices: row.notices,
      deliveryStatus: row.delivery_status,
      accountStatus: row.account_status,
      assignedAt: row.assigned_at,
      expiresAt: row.expires_at,
      transferable: row.transferable,
      transferRules: row.transfer_rules,
      remaining,
      dailyLimit: DAILY_LIMIT,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
