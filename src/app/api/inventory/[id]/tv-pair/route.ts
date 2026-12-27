import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser, sameOrigin } from "@/lib/auth";
import { decrypt, parsePayload } from "@/lib/crypto";
import { inspectNfTokenCredentials } from "@/lib/nftoken";
import { pairNetflixTvCode } from "@/lib/netflixTv";

/** Pairs the customer's Smart TV via Netflix /tv2 + CLCSScreenUpdate using their assigned item's encrypted cookie. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const parsedBody = z.object({ code: z.string().min(4).max(20) }).safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({ error: "Enter the 8-digit code shown on your Smart TV." }, { status: 400 });
  }

  const {
    rows: [row],
  } = await pool.query(
    `SELECT o.id, i.payload_enc, i.status AS account_status
       FROM orders o
       JOIN inventory i ON i.id = o.inventory_id
      WHERE o.id = $1 AND o.user_id = $2`,
    [id.data, user.id]
  );

  if (!row) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  if (row.account_status !== "assigned") {
    return NextResponse.json(
      { error: "This item is no longer active. Request a replacement first." },
      { status: 400 }
    );
  }

  const payload = parsePayload(decrypt(row.payload_enc));
  const { cookieSource } = inspectNfTokenCredentials(payload);
  if (!cookieSource) {
    return NextResponse.json(
      { error: "No session cookie is linked to this item. Click Get different account to get a cookie-backed account." },
      { status: 400 }
    );
  }

  const outcome = await pairNetflixTvCode(cookieSource, parsedBody.data.code);
  if (!outcome.ok) {
    const status =
      outcome.reason === "invalid_format" ||
      outcome.reason === "missing_cookie" ||
      outcome.reason === "expired_cookie" ||
      outcome.reason === "invalid_code"
        ? 400
        : 502;
    return NextResponse.json(
      {
        error: outcome.error,
        reason: outcome.reason,
      },
      { status, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      message: outcome.message,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
