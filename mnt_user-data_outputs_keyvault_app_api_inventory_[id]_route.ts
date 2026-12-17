import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";

/** Decrypts one delivery, only for the customer who owns the order. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { rows: [row] } = await pool.query(
    `SELECT i.payload_enc, i.instructions FROM orders o JOIN inventory i ON i.id = o.inventory_id
      WHERE o.id = $1 AND o.user_id = $2`, [id.data, user.id]);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ payload: decrypt(row.payload_enc), instructions: row.instructions },
    { headers: { "Cache-Control": "no-store" } });
}
