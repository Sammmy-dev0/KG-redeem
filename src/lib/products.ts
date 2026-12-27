import { pool } from "./db";
import { cachedQuery, invalidateCacheTags, requestMemo } from "./cache";

let productSchemaPromise: Promise<void> | null = null;

/** Ensure optional purchase_url & walkthrough video columns exist on products table. */
export function ensureProductPurchaseSchema() {
  if (!productSchemaPromise) {
    productSchemaPromise = pool
      .query(
        `ALTER TABLE products
           ADD COLUMN IF NOT EXISTS purchase_url text,
           ADD COLUMN IF NOT EXISTS walkthrough_android_url text,
           ADD COLUMN IF NOT EXISTS walkthrough_ios_url text`
      )
      .then(() => undefined)
      .catch((err) => {
        productSchemaPromise = null;
        throw err;
      });
  }
  return productSchemaPromise;
}

export async function invalidateProductsCache(): Promise<void> {
  await invalidateCacheTags("products");
}

export type PublicProductItem = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  category: string | null;
  logo_url: string | null;
  price_cents: number | null;
  currency: string | null;
  available: boolean;
  transferable: boolean;
  transfer_rules: string | null;
  daily_replacement_limit: number;
  purchase_url: string | null;
  in_stock: boolean;
  stock_count: number;
  orders_count: number;
};

async function fetchPublicProductsUncached(): Promise<PublicProductItem[]> {
  const sql = `SELECT p.id, p.slug, p.name, p.description, p.category, p.logo_url, p.price_cents, p.currency,
                      p.available, p.transferable, p.transfer_rules, p.daily_replacement_limit, p.purchase_url,
                      (p.available AND EXISTS (
                        SELECT 1 FROM inventory i
                         WHERE i.product_id = p.id AND i.status = 'available' AND (i.expires_at IS NULL OR i.expires_at > now())
                      )) AS in_stock,
                      (SELECT count(*)::int FROM inventory i
                        WHERE i.product_id = p.id AND i.status = 'available' AND (i.expires_at IS NULL OR i.expires_at > now())
                      ) AS stock_count,
                      (SELECT count(*)::int FROM orders o WHERE o.product_id = p.id) AS orders_count
                 FROM products p
                WHERE p.visible = true
                ORDER BY p.created_at DESC`;
  try {
    const { rows } = await pool.query(sql);
    return rows as PublicProductItem[];
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "42703") {
      await ensureProductPurchaseSchema();
      const { rows } = await pool.query(sql);
      return rows as PublicProductItem[];
    }
    throw err;
  }
}

export const getPublicProducts = requestMemo(async (): Promise<PublicProductItem[]> => {
  return cachedQuery("public-products-v1", ["products"], 30, fetchPublicProductsUncached);
});

const SAFE_SCHEMES = /^(https?:\/\/|discord:\/\/|tg:\/\/|mailto:)/i;
const BARE_DOMAIN = /^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i;

/**
 * Validates and normalizes product buy links (Discord, Telegram, WhatsApp, HTTPS URLs, or internal /paths).
 * Returns null for empty values and throws an Error for unsafe schemes (e.g. javascript:, data:).
 */
export function normalizePurchaseUrl(raw?: string | null): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  if (s.length > 500 || /\s/.test(s)) {
    throw new Error("Link cannot contain spaces and must be under 500 characters.");
  }
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  if (SAFE_SCHEMES.test(s)) return s;
  if (BARE_DOMAIN.test(s)) return `https://${s}`;
  throw new Error("Enter a valid link (https://..., discord.gg/..., t.me/..., or /path).");
}
