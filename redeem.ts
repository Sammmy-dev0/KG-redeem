import { pool } from "./db";
import { normalizeCode } from "./crypto";
import { lowStockCheck } from "./notify";

export type RedeemError = "invalid" | "already_redeemed" | "expired" | "disabled" | "out_of_stock";
type Result = { ok: true; orderId: string; productName: string } | { error: RedeemError };

/** One transaction: lock key -> validate -> claim stock -> write order. Any failure rolls everything back, so a key is never consumed without a delivery. */
export async function redeemKey(userId: string, raw: string): Promise<Result> {
  const code = normalizeCode(raw);
  if (!/^[A-Z0-9]{16}$/.test(code)) return { error: "invalid" };

  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const fail = async (error: RedeemError): Promise<Result> => { await db.query("ROLLBACK"); return { error }; };

    // FOR UPDATE: concurrent attempts on the same key queue here, so only one can pass the checks below.
    const { rows: [k] } = await db.query(
      `SELECT k.id, k.product_id, k.status, k.expires_at, k.max_redemptions, k.redeemed_count, p.name, p.available
         FROM redeem_keys k JOIN products p ON p.id = k.product_id
        WHERE k.code = $1 FOR UPDATE OF k`, [code]);
    if (!k) return fail("invalid");
    if (k.status === "disabled") return fail("disabled");
    if (k.status === "expired" || (k.expires_at && new Date(k.expires_at) <= new Date())) return fail("expired");
    const mine = await db.query(`SELECT 1 FROM redemptions WHERE key_id = $1 AND user_id = $2`, [k.id, userId]);
    if (mine.rowCount || k.redeemed_count >= k.max_redemptions) return fail("already_redeemed");
    if (!k.available) return fail("out_of_stock");

    // SKIP LOCKED: two different keys redeemed at once never fight over the same stock item.
    const { rows: [item] } = await db.query(
      `SELECT id FROM inventory
        WHERE product_id = $1 AND status = 'available' AND (expires_at IS NULL OR expires_at > now())
        ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED`, [k.product_id]);
    if (!item) return fail("out_of_stock");

    await db.query(`UPDATE inventory SET status = 'assigned', assigned_to = $2, assigned_at = now() WHERE id = $1`, [item.id, userId]);
    const { rows: [o] } = await db.query(
      `INSERT INTO orders (user_id, product_id, inventory_id) VALUES ($1,$2,$3) RETURNING id`, [userId, k.product_id, item.id]);
    await db.query(`INSERT INTO redemptions (key_id, user_id, order_id) VALUES ($1,$2,$3)`, [k.id, userId, o.id]);
    await db.query(`UPDATE redeem_keys SET redeemed_count = redeemed_count + 1 WHERE id = $1`, [k.id]);
    await db.query(
      `INSERT INTO notifications (audience, user_id, title, body) VALUES ('customer', $1, 'Product delivered', $2)`,
      [userId, `${k.name} was added to your inventory.`]);
    await lowStockCheck(db, k.product_id, k.name);
    await db.query("COMMIT");
    return { ok: true, orderId: o.id, productName: k.name };
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
