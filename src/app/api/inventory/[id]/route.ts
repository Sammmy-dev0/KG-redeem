import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { decrypt, parsePayload } from "@/lib/crypto";
import { interpolatePlaceholders } from "@/lib/delivery";
import { inspectNfTokenCredentials } from "@/lib/nftoken";
import { ensureProductPurchaseSchema } from "@/lib/products";
import { DAILY_LIMIT, replacementsLeft } from "@/lib/replace";

/** Decrypts a single delivered inventory item strictly for the owning customer. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await ensureProductPurchaseSchema();

  const {
    rows: [row],
  } = await pool.query(
    `SELECT o.id, o.delivery_status, o.created_at, p.name, p.category, p.delivery_instructions, p.transferable, p.transfer_rules,
            p.walkthrough_android_url, p.walkthrough_ios_url,
            u.username, u.email,
            i.payload_enc, i.instructions, i.notices, i.status AS account_status, i.assigned_at, i.expires_at
       FROM orders o
       JOIN products p ON p.id = o.product_id
       JOIN users u ON u.id = o.user_id
       JOIN inventory i ON i.id = o.inventory_id
      WHERE o.id = $1 AND o.user_id = $2`,
    [id.data, user.id]
  );
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const decrypted = decrypt(row.payload_enc);
  const rawCredentials = parsePayload(decrypted);
  const { safeCredentials, nfTokenUrl, canRefreshNfToken, hasTvLogin } = inspectNfTokenCredentials(
    rawCredentials,
    { name: row.name, category: row.category }
  );
  const remaining = await replacementsLeft(user.id);

  const ctx = {
    productName: row.name,
    customerUsername: row.username,
    customerEmail: row.email,
    orderId: `ORD-${row.id.slice(0, 8).toUpperCase()}`,
    redeemedDate: new Date(row.created_at).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }),
    credentialsEmail: safeCredentials.email || safeCredentials.username || "",
    credentialsKey: safeCredentials.accessKey || nfTokenUrl || safeCredentials.raw || "",
  };
  const productInstrHtml = row.delivery_instructions ? interpolatePlaceholders(row.delivery_instructions, ctx) : "";
  const itemInstrHtml = row.instructions ? interpolatePlaceholders(row.instructions, ctx) : "";
  const instructionsHtml =
    [productInstrHtml, itemInstrHtml].filter(Boolean).join('<div class="my-2 border-t border-white/10 pt-2"></div>') ||
    null;

  return NextResponse.json(
    {
      payload: safeCredentials.raw ?? "",
      credentials: safeCredentials,
      nfTokenUrl,
      canRefreshNfToken,
      hasTvLogin,
      walkthroughAndroidUrl: row.walkthrough_android_url ?? null,
      walkthroughIosUrl: row.walkthrough_ios_url ?? null,
      instructions: row.instructions,
      instructionsHtml,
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
