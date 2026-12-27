import { pool } from "./db";
import { logStockHistory, lowStockCheck } from "./notify";
import { claimVerifiedInventoryItem } from "./stockClaim";

export const DAILY_LIMIT = 10;
export type ReplaceError = "not_found" | "limit" | "product_limit" | "cooldown" | "out_of_stock";

let schemaPromise: Promise<void> | null = null;

/** Ensure timezone tracking columns exist and migrate legacy 7/day product defaults to 10 once. */
export function ensureReplaceSchema() {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await pool.query(
        `ALTER TABLE users
           ADD COLUMN IF NOT EXISTS timezone text,
           ADD COLUMN IF NOT EXISTS timezone_updated_at timestamptz`
      );
      await pool.query(`ALTER TABLE products ALTER COLUMN daily_replacement_limit SET DEFAULT 10`);
      await pool.query(
        `CREATE TABLE IF NOT EXISTS app_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`
      );
      const mig = await pool.query(
        `INSERT INTO app_migrations (id) VALUES ('replace_limit_10_v1') ON CONFLICT DO NOTHING RETURNING id`
      );
      if ((mig.rowCount ?? 0) > 0) {
        await pool.query(
          `UPDATE products SET daily_replacement_limit = 10 WHERE daily_replacement_limit > 0 AND daily_replacement_limit < 10`
        );
      }
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}

/** Validate an IANA timezone name (e.g. 'Asia/Kolkata', 'America/New_York'); returns null if invalid. */
export function parseValidTimeZone(tz?: string | null): string | null {
  if (!tz || typeof tz !== "string") return null;
  const candidate = tz.trim();
  if (!candidate || candidate.length > 64) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate }).format();
    return candidate;
  } catch {
    return null;
  }
}

function localPartsInZone(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, number> = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== "literal") map[p.type] = Number(p.value);
  }
  return map;
}

function resolveMidnightUtc(year: number, month: number, day: number, timeZone: string): Date {
  const targetAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  const asUtc = (ms: number) => {
    const p = localPartsInZone(new Date(ms), timeZone);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  };
  let candidate = targetAsUtc - (asUtc(targetAsUtc) - targetAsUtc);
  candidate -= asUtc(candidate) - targetAsUtc;
  return new Date(candidate);
}

/**
 * Returns [dayStart, nextReset] in UTC corresponding to 12:00 AM today and 12:00 AM tomorrow
 * in the customer's local IANA time zone.
 */
export function getLocalDayBounds(now: Date, timeZone: string): { dayStart: Date; nextReset: Date; timeZone: string } {
  const tz = parseValidTimeZone(timeZone) ?? "UTC";
  const p = localPartsInZone(now, tz);
  const dayStart = resolveMidnightUtc(p.year, p.month, p.day, tz);
  // Step 12h into tomorrow local date so DST shifts never skip or repeat a calendar date
  const nextParts = localPartsInZone(new Date(dayStart.getTime() + 36 * 60 * 60 * 1000), tz);
  const nextReset = resolveMidnightUtc(nextParts.year, nextParts.month, nextParts.day, tz);
  return { dayStart, nextReset, timeZone: tz };
}

/**
 * Resolves and persists the customer's local IANA timezone.
 * Prevents timezone-hopping abuse by throttling manual/client timezone switches to once per 24 hours.
 */
export async function resolveUserTimeZone(userId: string, hintTz?: string | null): Promise<string> {
  const validHint = parseValidTimeZone(hintTz);

  let u: { timezone?: string | null; timezone_updated_at?: string | Date | null } | undefined;
  try {
    const res = await pool.query(`SELECT timezone, timezone_updated_at FROM users WHERE id = $1`, [userId]);
    u = res.rows[0];
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "42703") {
      await ensureReplaceSchema();
      const res = await pool.query(`SELECT timezone, timezone_updated_at FROM users WHERE id = $1`, [userId]);
      u = res.rows[0];
    } else {
      throw err;
    }
  }

  const stored = parseValidTimeZone(u?.timezone);
  if (!validHint) return stored ?? "UTC";
  if (stored === validHint) return stored;

  const canSwitch =
    !stored ||
    !u?.timezone_updated_at ||
    Date.now() - new Date(u.timezone_updated_at).getTime() >= 24 * 60 * 60 * 1000;

  if (canSwitch) {
    await pool.query(`UPDATE users SET timezone = $2, timezone_updated_at = now() WHERE id = $1`, [
      userId,
      validHint,
    ]);
    return validHint;
  }

  return stored;
}

export async function replacementsStatus(userId: string, hintTz?: string | null) {
  const tz = await resolveUserTimeZone(userId, hintTz);
  const { dayStart, nextReset } = getLocalDayBounds(new Date(), tz);
  const {
    rows: [r],
  } = await pool.query(
    `SELECT count(*)::int AS n FROM account_replacements
      WHERE user_id = $1 AND created_at >= $2`,
    [userId, dayStart]
  );
  return {
    remaining: Math.max(0, DAILY_LIMIT - r.n),
    dailyLimit: DAILY_LIMIT,
    timezone: tz,
    resetsAt: nextReset.toISOString(),
  };
}

export async function replacementsLeft(userId: string, hintTz?: string | null): Promise<number> {
  const s = await replacementsStatus(userId, hintTz);
  return s.remaining;
}

/**
 * Retires the customer's current item and delivers a fresh one from stock, atomically.
 * Limits reset cleanly at 12:00 AM midnight in the customer's local time zone.
 * If stock is empty, nothing changes and no daily change is consumed.
 */
export async function replaceAccount(userId: string, orderId: string, reason: string | null, hintTz?: string | null) {
  const tz = await resolveUserTimeZone(userId, hintTz);
  const { dayStart, nextReset } = getLocalDayBounds(new Date(), tz);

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
        WHERE a.user_id = $1 AND a.created_at >= $4`,
      [userId, o.product_id, orderId, dayStart]
    );
    if (u.total >= DAILY_LIMIT) return fail("limit");
    if (u.for_product >= o.daily_replacement_limit) return fail("product_limit");
    if (u.last_for_order && Date.now() - new Date(u.last_for_order).getTime() < 60_000) {
      return fail("cooldown");
    }

    const claim = await claimVerifiedInventoryItem(db, {
      productId: o.product_id,
      deliveryOrder: o.delivery_order,
      contextLabel: `Customer replacement (${orderId.slice(0, 8).toUpperCase()})`,
    });
    if (!claim.ok) {
      if (claim.skippedDead > 0) {
        await lowStockCheck(db, o.product_id, o.name);
        await db.query("COMMIT");
        return { error: "out_of_stock" } as const;
      }
      return fail("out_of_stock");
    }
    const nextItemId = claim.itemId;

    await db.query(`UPDATE inventory SET status = 'disabled' WHERE id = $1`, [o.inventory_id]);
    await db.query(
      `UPDATE inventory SET status = 'assigned', assigned_to = $2, assigned_at = now() WHERE id = $1`,
      [nextItemId, userId]
    );
    await db.query(`UPDATE orders SET inventory_id = $2 WHERE id = $1`, [orderId, nextItemId]);
    await db.query(
      `INSERT INTO account_replacements (order_id, user_id, old_inventory_id, new_inventory_id, reason)
       VALUES ($1, $2, $3, $4, $5)`,
      [orderId, userId, o.inventory_id, nextItemId, reason]
    );
    await logStockHistory(db, {
      productId: o.product_id,
      inventoryId: nextItemId,
      action: "replaced_customer",
      delta: -1,
      details: `Customer replacement for order ${orderId.slice(0, 8).toUpperCase()}${
        claim.verifiedCookie ? " (cookie & NFToken verified)" : ""
      }`,
    });
    await db.query(
      `INSERT INTO notifications (audience, user_id, title, body) VALUES ('customer', $1, 'Account replaced', $2)`,
      [userId, `Your ${o.name} account was replaced with a new one.`]
    );

    if (u.total + 1 >= 8) {
      await db.query(
        `INSERT INTO notifications (audience, title, body) VALUES ('admin', 'Unusual replacement activity', $1)`,
        [`Customer ${userId} has performed ${u.total + 1} replacements today (${tz}).`]
      );
    }

    await lowStockCheck(db, o.product_id, o.name);
    await db.query("COMMIT");
    return {
      ok: true,
      remaining: Math.max(0, DAILY_LIMIT - u.total - 1),
      dailyLimit: DAILY_LIMIT,
      resetsAt: nextReset.toISOString(),
      verified: claim.verifiedCookie,
      skippedDead: claim.skippedDead,
    } as const;
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
