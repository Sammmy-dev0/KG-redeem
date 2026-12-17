import { pool } from "./db";
import { logStockHistory, lowStockCheck, stockOrderClause } from "./notify";

export const DAILY_LIMIT = 7;
export type ReplaceError = "not_found" | "limit" | "product_limit" | "cooldown" | "out_of_stock";

export async function replacementsLeft(userId: string): Promise<number> {
  const {
    rows: [r],
  } = await pool.query(
    `SELECT count(*)::int AS n FROM account_replacements
      WHERE user_id = $1 AND created_at > now() - interval '24 hours'`,
    [userId]
  );
  return Math.max(0, DAILY_LIMIT - r.n);
}

/**
 * Retires the customer's current item and delivers a fresh one from stock, atomically.
 * If stock is empty, nothing changes and no daily change is consumed.
 */
export async function replaceAccount(userId: string, orderId: string, reason: string | null) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const fail = async (error: ReplaceError) => {
      await db.query("ROLLBACK");
      return { error } as const;
    };

    await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [userId]);

    const {
      rows: [o],
    } = await db.query(
      `SELECT o.id, o.product_id, o.inventory_id, p.name, p.daily_replacement_limit, p.delivery_order
         FROM orders o
         JOIN products p ON p.id = o.product_id
        WHERE o.id = $1 AND o.user_id = $2 AND o.inventory_id IS NOT NULL
          FOR UPDATE OF o`,
      [orderId, userId]
    );
    if (!o) return fail("not_found");

    const {
      rows: [u],
    } = await db.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE x.product_id = $2)::int AS for_product,
              max(a.created_at) FILTER (WHERE a.order_id = $3) AS last_for_order
         FROM account_replacements a
         JOIN orders x ON x.id = a.order_id
        WHERE a.user_id = $1 AND a.created_at > now() - interval '24 hours'`,
      [userId, o.product_id, orderId]
    );
    if (u.total >= DAILY_LIMIT) return fail("limit");
    if (u.for_product >= o.daily_replacement_limit) return fail("product_limit");
    if (u.last_for_order && Date.now() - new Date(u.last_for_order).getTime() < 60_000) {
      return fail("cooldown");
    }

    const orderBy = stockOrderClause(o.delivery_order);
    const {
      rows: [nextItem],
    } = await db.query(
      `SELECT id FROM inventory
        WHERE product_id = $1 AND status = 'available' AND (expires_at IS NULL OR expires_at > now())
        ORDER BY ${orderBy}
        LIMIT 1
          FOR UPDATE SKIP LOCKED`,
      [o.product_id]
    );
    if (!nextItem) return fail("out_of_stock");

    await db.query(`UPDATE inventory SET status = 'disabled' WHERE id = $1`, [o.inventory_id]);
    await db.query(
      `UPDATE inventory SET status = 'assigned', assigned_to = $2, assigned_at = now() WHERE id = $1`,
      [nextItem.id, userId]
    );
    await db.query(`UPDATE orders SET inventory_id = $2 WHERE id = $1`, [orderId, nextItem.id]);
    await db.query(
      `INSERT INTO account_replacements (order_id, user_id, old_inventory_id, new_inventory_id, reason)
       VALUES ($1, $2, $3, $4, $5)`,
      [orderId, userId, o.inventory_id, nextItem.id, reason]
    );
    await logStockHistory(db, {
      productId: o.product_id,
      inventoryId: nextItem.id,
      action: "replaced_customer",
      delta: -1,
      details: `Customer replacement for order ${orderId.slice(0, 8).toUpperCase()}`,
    });
    await db.query(
      `INSERT INTO notifications (audience, user_id, title, body) VALUES ('customer', $1, 'Account replaced', $2)`,
      [userId, `Your ${o.name} account was replaced with a new one.`]
    );

    if (u.total + 1 >= 5) {
      await db.query(
        `INSERT INTO notifications (audience, title, body) VALUES ('admin', 'Unusual replacement activity', $1)`,
        [`Customer ${userId} has performed ${u.total + 1} replacements in the last 24 hours.`]
      );
    }

    await lowStockCheck(db, o.product_id, o.name);
    await db.query("COMMIT");
    return { ok: true, remaining: Math.max(0, DAILY_LIMIT - u.total - 1) } as const;
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
