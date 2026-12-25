import { pool } from "./db";
import { normalizeCode } from "./crypto";
import { logStockHistory, lowStockCheck } from "./notify";
import { claimVerifiedInventoryItem } from "./stockClaim";

export type RedeemError = "invalid" | "already_redeemed" | "expired" | "disabled" | "out_of_stock";
export type RedeemResult =
  | { ok: true; orderId: string; productName: string }
  | { error: RedeemError };

/**
 * Atomic redemption inside one DB transaction:
 * lock key -> validate -> claim available stock -> create order & redemption -> notify.
 */
export async function redeemKey(userId: string, raw: string): Promise<RedeemResult> {
  const code = normalizeCode(raw);
  if (!/^[A-Z0-9]{8,32}$/.test(code)) return { error: "invalid" };

  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const fail = async (error: RedeemError): Promise<RedeemResult> => {
      await db.query("ROLLBACK");
      return { error };
    };

    const {
      rows: [k],
    } = await db.query(
      `SELECT k.id, k.product_id, k.status, k.expires_at, k.max_redemptions, k.redeemed_count, p.name, p.available, p.delivery_order
         FROM redeem_keys k
         JOIN products p ON p.id = k.product_id
        WHERE k.code = $1
          FOR UPDATE OF k`,
      [code]
    );
    if (!k) return fail("invalid");
    if (k.status === "disabled") return fail("disabled");
    if (k.status === "expired" || (k.expires_at && new Date(k.expires_at) <= new Date())) {
      return fail("expired");
    }

    const mine = await db.query(`SELECT 1 FROM redemptions WHERE key_id = $1 AND user_id = $2`, [
      k.id,
      userId,
    ]);
    if (mine.rowCount || k.redeemed_count >= k.max_redemptions) return fail("already_redeemed");
    if (!k.available) return fail("out_of_stock");

    const claim = await claimVerifiedInventoryItem(db, {
      productId: k.product_id,
      deliveryOrder: k.delivery_order,
      contextLabel: `Key redeem (${code.slice(0, 4)}…)`,
    });
    if (!claim.ok) {
      if (claim.skippedDead > 0) {
        await lowStockCheck(db, k.product_id, k.name);
        await db.query("COMMIT");
        return { error: "out_of_stock" };
      }
      return fail("out_of_stock");
    }
    const itemId = claim.itemId;

    await db.query(
      `UPDATE inventory SET status = 'assigned', assigned_to = $2, assigned_at = now() WHERE id = $1`,
      [itemId, userId]
    );
    const {
      rows: [order],
    } = await db.query(
      `INSERT INTO orders (user_id, product_id, inventory_id, delivery_status) VALUES ($1, $2, $3, 'delivered') RETURNING id`,
      [userId, k.product_id, itemId]
    );
    await db.query(`INSERT INTO redemptions (key_id, user_id, order_id) VALUES ($1, $2, $3)`, [
      k.id,
      userId,
      order.id,
    ]);
    await db.query(`UPDATE redeem_keys SET redeemed_count = redeemed_count + 1 WHERE id = $1`, [k.id]);
    await logStockHistory(db, {
      productId: k.product_id,
      inventoryId: itemId,
      action: "assigned",
      delta: -1,
      details: `Delivered for order ${order.id.slice(0, 8).toUpperCase()}${
        claim.verifiedCookie ? " (cookie & NFToken verified)" : ""
      }`,
    });
    await db.query(
      `INSERT INTO notifications (audience, user_id, title, body) VALUES ('customer', $1, 'Product delivered', $2)`,
      [userId, `${k.name} has been added to My Inventory.`]
    );

    await lowStockCheck(db, k.product_id, k.name);
    await db.query("COMMIT");
    return { ok: true, orderId: order.id, productName: k.name };
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
