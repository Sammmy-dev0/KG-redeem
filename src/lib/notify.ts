import type { PoolClient } from "pg";

export function stockOrderClause(order: string | null | undefined): string {
  switch (order) {
    case "lifo":
      return "created_at DESC";
    case "random":
      return "random()";
    case "fifo":
    default:
      return "created_at ASC";
  }
}

export async function logStockHistory(
  db: PoolClient | { query: PoolClient["query"] },
  params: {
    productId: string;
    inventoryId?: string | null;
    adminId?: string | null;
    action: string;
    delta?: number;
    details?: string | null;
  }
) {
  await db.query(
    `INSERT INTO stock_history (product_id, inventory_id, admin_id, action, item_count, delta, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      params.productId,
      params.inventoryId ?? null,
      params.adminId ?? null,
      params.action,
      Math.abs(params.delta ?? 0),
      params.delta ?? 0,
      params.details ?? null,
    ]
  );
}

/** Admin alert when a product drops to its configured threshold or 0. Call inside the transaction that took stock. */
export async function lowStockCheck(db: PoolClient, productId: string, name: string) {
  const {
    rows: [r],
  } = await db.query(
    `SELECT
       (SELECT count(*)::int FROM inventory WHERE product_id = $1 AND status = 'available' AND (expires_at IS NULL OR expires_at > now())) AS n,
       (SELECT low_stock_threshold FROM products WHERE id = $1) AS threshold`,
    [productId]
  );
  const threshold = typeof r?.threshold === "number" ? r.threshold : 5;
  if (r && (r.n === 0 || (threshold > 0 && r.n === threshold))) {
    await db.query(
      `INSERT INTO notifications (audience, title, body) VALUES ('admin', $1, $2)`,
      [r.n === 0 ? "Out of stock" : "Low stock", `${name} has ${r.n} item(s) available.`]
    );
  }
}
