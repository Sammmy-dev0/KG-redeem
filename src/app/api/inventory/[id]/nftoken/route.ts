import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser, sameOrigin } from "@/lib/auth";
import { decrypt, parsePayload } from "@/lib/crypto";
import { generateNfTokenFromRaw, inspectNfTokenCredentials } from "@/lib/nftoken";

/** Generates a fresh NFToken browser login URL from the encrypted cookie stored on the customer's inventory item. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "Not found" }, { status: 404 });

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
    return NextResponse.json({ error: "This item is no longer active. Request a replacement first." }, { status: 400 });
  }

  const parsed = parsePayload(decrypt(row.payload_enc));
  const { cookieSource, nfTokenUrl } = inspectNfTokenCredentials(parsed);

  if (!cookieSource) {
    if (nfTokenUrl) {
      return NextResponse.json({ ok: true, loginUrl: nfTokenUrl, expiresIso: null, cached: true });
    }
    return NextResponse.json(
      { error: "No refreshable session cookie is linked to this item." },
      { status: 400 }
    );
  }

  try {
    const res = await generateNfTokenFromRaw(cookieSource);
    return NextResponse.json(
      {
        ok: true,
        token: res.token,
        loginUrl: res.loginUrl,
        expiresUnix: res.expiresUnix,
        expiresIso: res.expiresIso,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          (err as Error)?.message ||
          "Could not refresh the Netflix login link. Try Request Replacement if the session expired.",
      },
      { status: 502 }
    );
  }
}
