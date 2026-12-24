import { pool } from "./db";

let productSchemaPromise: Promise<void> | null = null;

/** Ensure optional purchase_url & walkthrough video columns exist on products table. */
export function ensureProductPurchaseSchema() {
  if (!productSchemaPromise) {
    productSchemaPromise = (async () => {
      await pool.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS purchase_url text`);
      await pool.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS walkthrough_android_url text`);
      await pool.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS walkthrough_ios_url text`);
    })().catch((err) => {
      productSchemaPromise = null;
      throw err;
    });
  }
  return productSchemaPromise;
}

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
