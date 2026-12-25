import type { PoolClient } from "pg";
import { decrypt, encrypt, parsePayload, serializePayload } from "./crypto";
import { generateNfTokenFromRaw, inspectNfTokenCredentials } from "./nftoken";
import { logStockHistory, stockOrderClause } from "./notify";

export const MAX_COOKIE_CHECKS_PER_CLAIM = 12;

export type ClaimVerifiedResult =
  | { ok: true; itemId: string; verifiedCookie: boolean; skippedDead: number }
  | { ok: false; skippedDead: number };

/**
 * Selects an available stock item for a product. If the item carries an encrypted
 * Netflix session cookie, verifies it live and mints a fresh NFToken URL before delivery.
 * Any dead/expired cookies encountered are retired as `expired` and skipped automatically.
 */
export async function claimVerifiedInventoryItem(
  db: PoolClient,
  opts: {
    productId: string;
    deliveryOrder?: string | null;
    contextLabel: string;
    maxChecks?: number;
    verifyFn?: typeof generateNfTokenFromRaw;
  }
): Promise<ClaimVerifiedResult> {
  const orderBy = stockOrderClause(opts.deliveryOrder);
  const maxChecks = opts.maxChecks ?? MAX_COOKIE_CHECKS_PER_CLAIM;
  const verifyFn = opts.verifyFn ?? generateNfTokenFromRaw;

  const checkedIds: string[] = [];
  let skippedDead = 0;

  for (let attempt = 0; attempt < maxChecks; attempt++) {
    const {
      rows: [cand],
    } = await db.query<{ id: string; payload_enc: Buffer }>(
      `SELECT id, payload_enc
         FROM inventory
        WHERE product_id = $1
          AND status = 'available'
          AND (expires_at IS NULL OR expires_at > now())
          AND NOT (id = ANY($2::uuid[]))
        ORDER BY ${orderBy}
        LIMIT 1
          FOR UPDATE SKIP LOCKED`,
      [opts.productId, checkedIds]
    );

    if (!cand) {
      return { ok: false, skippedDead };
    }

    checkedIds.push(cand.id);

    let parsed;
    try {
      parsed = parsePayload(decrypt(cand.payload_enc));
    } catch {
      parsed = null;
    }

    if (!parsed) {
      return { ok: true, itemId: cand.id, verifiedCookie: false, skippedDead };
    }

    const { cookieSource } = inspectNfTokenCredentials(parsed);
    if (!cookieSource) {
      return { ok: true, itemId: cand.id, verifiedCookie: false, skippedDead };
    }

    try {
      const fresh = await verifyFn(cookieSource);
      const updatedSerialized = serializePayload({
        ...parsed,
        nfCookie: cookieSource,
        nfTokenUrl: fresh.loginUrl,
      });
      await db.query(`UPDATE inventory SET payload_enc = $2 WHERE id = $1`, [
        cand.id,
        encrypt(updatedSerialized),
      ]);
      return { ok: true, itemId: cand.id, verifiedCookie: true, skippedDead };
    } catch (err) {
      skippedDead++;
      await db.query(`UPDATE inventory SET status = 'expired' WHERE id = $1`, [cand.id]);
      await logStockHistory(db, {
        productId: opts.productId,
        inventoryId: cand.id,
        action: "dead_cookie_skipped",
        delta: -1,
        details: `${opts.contextLabel}: skipped dead cookie (${(err as Error)?.message || "invalid session"})`,
      });
    }
  }

  return { ok: false, skippedDead };
}
