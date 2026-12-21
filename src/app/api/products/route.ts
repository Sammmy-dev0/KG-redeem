import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { ensureProductPurchaseSchema } from "@/lib/products";

export async function GET() {
  await ensureProductPurchaseSchema();
  const { rows } = await pool.query(
    `SELECT p.id, p.slug, p.name, p.description, p.category, p.logo_url, p.price_cents, p.currency,
            p.available, p.transferable, p.transfer_rules, p.daily_replacement_limit, p.purchase_url,
            (p.available AND EXISTS (
              SELECT 1 FROM inventory i
               WHERE i.product_id = p.id AND i.status = 'available' AND (i.expires_at IS NULL OR i.expires_at > now())
            )) AS in_stock,
            (SELECT count(*)::int FROM inventory i
              WHERE i.product_id = p.id AND i.status = 'available' AND (i.expires_at IS NULL OR i.expires_at > now())
            ) AS stock_count
       FROM products p
      WHERE p.visible = true
      ORDER BY p.created_at DESC`
  );
  return NextResponse.json({ products: rows }, { headers: { "Cache-Control": "no-store" } });
}
