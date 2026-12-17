import { pool } from "./db";

export type TransferError =
  | "not_found"
  | "not_transferable"
  | "inactive_item"
  | "recipient_not_found"
  | "self_transfer";

export async function transferEntitlement(
  fromUserId: string,
  orderId: string,
  recipientIdentifier: string,
  note: string | null
) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const fail = async (error: TransferError) => {
      await db.query("ROLLBACK");
      return { error } as const;
    };

    const {
      rows: [o],
    } = await db.query(
      `SELECT o.id, o.product_id, o.inventory_id, p.name, p.transferable, i.status AS inv_status
         FROM orders o
         JOIN products p ON p.id = o.product_id
         LEFT JOIN inventory i ON i.id = o.inventory_id
        WHERE o.id = $1 AND o.user_id = $2
          FOR UPDATE OF o`,
      [orderId, fromUserId]
    );
    if (!o) return fail("not_found");
    if (!o.transferable) return fail("not_transferable");
    if (!o.inventory_id || o.inv_status !== "assigned") return fail("inactive_item");

    const trimmed = recipientIdentifier.trim();
    const col = trimmed.includes("@") ? "email" : "username";
    const {
      rows: [target],
    } = await db.query(
      `SELECT id, username, status FROM users WHERE ${col} = $1 AND status = 'active'`,
      [trimmed]
    );
    if (!target) return fail("recipient_not_found");
    if (target.id === fromUserId) return fail("self_transfer");

    await db.query(`UPDATE orders SET user_id = $2 WHERE id = $1`, [orderId, target.id]);
    await db.query(`UPDATE inventory SET assigned_to = $2, assigned_at = now() WHERE id = $1`, [
      o.inventory_id,
      target.id,
    ]);
    await db.query(
      `INSERT INTO entitlement_transfers (order_id, from_user_id, to_user_id, note)
       VALUES ($1, $2, $3, $4)`,
      [orderId, fromUserId, target.id, note]
    );

    await db.query(
      `INSERT INTO notifications (audience, user_id, title, body) VALUES ('customer', $1, 'Product transferred', $2)`,
      [fromUserId, `You transferred ${o.name} to ${target.username}.`]
    );
    await db.query(
      `INSERT INTO notifications (audience, user_id, title, body) VALUES ('customer', $1, 'Product received', $2)`,
      [target.id, `${o.name} was transferred to your inventory.`]
    );

    await db.query("COMMIT");
    return { ok: true, recipient: target.username as string } as const;
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
