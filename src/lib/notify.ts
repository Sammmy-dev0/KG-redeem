import type { PoolClient } from "pg";

/** Admin alert when a product drops to 4 items left, and again at 0. Call inside the transaction that took stock. */
export async function lowStockCheck(db: PoolClient, productId: string, name: string) {
  const { rows: [r] } = await db.query(
    `SELECT count(*)::int AS n FROM inventory WHERE product_id = $1 AND status = 'available' AND (expires_at IS NULL OR expires_at > now())`,
    [productId]
  );
  if (r.n === 0 || r.n === 4) {
    await db.query(
      `INSERT INTO notifications (audience, title, body) VALUES ('admin', $1, $2)`,
      [r.n === 0 ? "Out of stock" : "Low stock", `${name} has ${r.n} item(s) available.`]
    );
  }
}
