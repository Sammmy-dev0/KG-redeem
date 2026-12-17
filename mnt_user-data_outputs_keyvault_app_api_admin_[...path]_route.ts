import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { sameOrigin, clientIp } from "@/lib/auth";
import { getAdmin, adminLogin, adminLogout, audit, type Admin } from "@/lib/admin";
import { encrypt, randomFrom } from "@/lib/crypto";

const J = (d: unknown, status = 200) => NextResponse.json(d, { status });
const uuid = z.string().uuid();
const ids = z.object({ ids: z.array(uuid).min(1).max(5000) });
const date = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).nullish().transform(v => v || null);
const fmt = (c: string) => c.match(/.{4}/g)!.join("-");
const csvCell = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
const redact = (b: any) => Object.fromEntries(Object.entries(b ?? {}).filter(([k]) => !["payload", "csv"].includes(k)));

const product = z.object({
  name: z.string().min(1).max(100), description: z.string().max(500).nullish(), category: z.string().max(50).nullish(),
  logo_url: z.union([z.literal(""), z.string().regex(/^https?:\/\/\S+$/).max(500)]).nullish(),
  price_cents: z.number().int().min(0).nullish(),
  visible: z.boolean().default(true), available: z.boolean().default(true),
  daily_replacement_limit: z.number().int().min(0).max(50).default(7), transferable: z.boolean().default(false),
});

const KEYS_SQL = `SELECT * FROM (
  SELECT k.id, k.code, k.product_id, p.name AS product, k.created_at, k.expires_at, k.redeemed_count, k.max_redemptions,
    CASE WHEN k.status = 'disabled' THEN 'disabled'
         WHEN k.redeemed_count >= k.max_redemptions THEN 'redeemed'
         WHEN k.status = 'expired' OR k.expires_at <= now() THEN 'expired' ELSE 'active' END AS state,
    (SELECT string_agg(u.username, ', ') FROM redemptions r JOIN users u ON u.id = r.user_id WHERE r.key_id = k.id) AS redeemed_by,
    (SELECT max(r.created_at) FROM redemptions r WHERE r.key_id = k.id) AS redeemed_at
  FROM redeem_keys k JOIN products p ON p.id = k.product_id) t
  WHERE ($1::text IS NULL OR state = $1) AND ($2::uuid IS NULL OR product_id = $2) AND ($3::text IS NULL OR code LIKE $3)
  ORDER BY created_at DESC LIMIT $4`;
const keyArgs = (u: URL, limit: number) => [u.searchParams.get("state") || null, u.searchParams.get("product") || null,
  u.searchParams.get("q") ? `%${u.searchParams.get("q")!.toUpperCase().replace(/[^A-Z0-9]/g, "")}%` : null, limit];

async function route(method: string, path: string, req: Request, body: any, admin: Admin) {
  const url = new URL(req.url);
  switch (`${method} ${path}`) {
    case "GET stats": {
      const { rows: [s] } = await pool.query(`SELECT
        (SELECT count(*) FROM users)::int customers,
        (SELECT count(*) FROM redeem_keys)::int keys_total,
        (SELECT count(*) FROM redeem_keys WHERE status = 'active' AND redeemed_count < max_redemptions AND (expires_at IS NULL OR expires_at > now()))::int keys_available,
        (SELECT count(*) FROM redeem_keys WHERE redeemed_count > 0)::int keys_redeemed,
        (SELECT count(*) FROM redeem_keys WHERE redeemed_count = 0 AND (status = 'expired' OR expires_at <= now()))::int keys_expired,
        (SELECT count(*) FROM inventory)::int stock_total,
        (SELECT count(*) FROM inventory WHERE status = 'available')::int stock_available,
        (SELECT count(*) FROM orders WHERE delivery_status = 'delivered')::int delivered,
        (SELECT count(*) FROM redemptions WHERE created_at >= date_trunc('day', now()))::int redeemed_today`);
      const { rows: recent } = await pool.query(
        `SELECT u.username, p.name AS product, r.created_at FROM redemptions r JOIN users u ON u.id = r.user_id
           JOIN orders o ON o.id = r.order_id JOIN products p ON p.id = o.product_id ORDER BY r.created_at DESC LIMIT 8`);
      return J({ ...s, recent });
    }

    case "GET products": {
      const { rows } = await pool.query(
        `SELECT p.*, count(i.id) FILTER (WHERE i.status = 'available')::int AS stock_available,
                count(i.id) FILTER (WHERE i.status = 'assigned')::int AS stock_assigned, count(i.id)::int AS stock_total
           FROM products p LEFT JOIN inventory i ON i.product_id = p.id GROUP BY p.id ORDER BY p.created_at DESC`);
      return J({ products: rows });
    }
    case "POST products": {
      const d = product.parse(body);
      const slug = d.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "product";
      const { rows: [p] } = await pool.query(
        `INSERT INTO products (slug, name, description, category, logo_url, price_cents, visible, available, daily_replacement_limit, transferable)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [slug, d.name, d.description, d.category, d.logo_url || null, d.price_cents ?? null, d.visible, d.available, d.daily_replacement_limit, d.transferable]);
      return J({ id: p.id }, 201);
    }
    case "POST products/update": {
      const { id, ...rest } = product.partial().extend({ id: uuid }).parse(body);
      const sets = Object.entries(rest).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v === "" ? null : v] as const);
      if (!sets.length) return J({ error: "Nothing to update" }, 400);
      await pool.query(`UPDATE products SET ${sets.map(([k], i) => `${k} = $${i + 2}`).join(", ")} WHERE id = $1`, [id, ...sets.map(([, v]) => v)]); // keys come from the zod schema, not the request
      return J({ ok: true });
    }
    case "POST products/delete": {
      const { id } = z.object({ id: uuid }).parse(body);
      await pool.query(`DELETE FROM products WHERE id = $1`, [id]); // FK error -> "in use": disable it instead
      return J({ ok: true });
    }

    case "GET stock": {
      const p = url.searchParams;
      const { rows } = await pool.query(
        `SELECT i.id, pr.name AS product, i.status, i.instructions, i.expires_at, i.created_at, u.username AS assigned_to
           FROM inventory i JOIN products pr ON pr.id = i.product_id LEFT JOIN users u ON u.id = i.assigned_to
          WHERE ($1::uuid IS NULL OR i.product_id = $1) AND ($2::text IS NULL OR i.status = $2) AND ($3::text IS NULL OR i.id::text ILIKE $3 || '%')
          ORDER BY i.created_at DESC LIMIT 200`, [p.get("product") || null, p.get("status") || null, p.get("q")?.replace(/[^0-9a-fA-F-]/g, "") || null]);
      return J({ rows });
    }
    case "POST stock/add": {
      const d = z.object({ productId: uuid, payload: z.string().min(1).max(2000), instructions: z.string().max(1000).nullish(), expiresAt: date }).parse(body);
      await pool.query(`INSERT INTO inventory (product_id, payload_enc, instructions, expires_at) VALUES ($1,$2,$3,$4)`,
        [d.productId, encrypt(d.payload), d.instructions || null, d.expiresAt]);
      return J({ ok: true }, 201);
    }
    case "POST stock/bulk": { // CSV lines: payload[,instructions[,YYYY-MM-DD expiry]]
      const d = z.object({ productId: uuid, csv: z.string().max(2_000_000) }).parse(body);
      const lines = d.csv.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      if (/^payload\b/i.test(lines[0] ?? "")) lines.shift();
      if (!lines.length || lines.length > 5000) return J({ error: "Provide 1 to 5,000 rows" }, 400);
      const db = await pool.connect();
      try {
        await db.query("BEGIN");
        for (const l of lines) {
          const [payload, instr, exp] = l.split(",").map(s => s.trim());
          if (!payload || payload.length > 2000) throw new Error(`Bad row: ${l.slice(0, 40)}`);
          await db.query(`INSERT INTO inventory (product_id, payload_enc, instructions, expires_at) VALUES ($1,$2,$3,$4)`,
            [d.productId, encrypt(payload), instr || null, /^\d{4}-\d{2}-\d{2}$/.test(exp ?? "") ? exp : null]);
        }
        await db.query("COMMIT");
      } catch (e: any) { await db.query("ROLLBACK"); return J({ error: e.message }, 400); } finally { db.release(); }
      return J({ added: lines.length }, 201);
    }
    case "POST stock/edit": {
      const d = z.object({ id: uuid, payload: z.string().max(2000).nullish(), instructions: z.string().max(1000).nullish(), expiresAt: date }).parse(body);
      await pool.query(`UPDATE inventory SET payload_enc = COALESCE($2, payload_enc), instructions = COALESCE($3, instructions), expires_at = COALESCE($4, expires_at) WHERE id = $1`,
        [d.id, d.payload ? encrypt(d.payload) : null, d.instructions || null, d.expiresAt]);
      return J({ ok: true });
    }
    case "POST stock/status": {
      const d = ids.extend({ status: z.enum(["available", "disabled"]) }).parse(body);
      const r = await pool.query(`UPDATE inventory SET status = $2 WHERE id = ANY($1) AND status IN ('available','disabled','expired')`, [d.ids, d.status]);
      return J({ count: r.rowCount });
    }
    case "POST stock/delete": { // unused stock only: never assigned, never part of a replacement
      const d = ids.parse(body);
      const r = await pool.query(
        `DELETE FROM inventory i WHERE i.id = ANY($1) AND i.status <> 'assigned'
           AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.inventory_id = i.id)
           AND NOT EXISTS (SELECT 1 FROM account_replacements a WHERE a.old_inventory_id = i.id OR a.new_inventory_id = i.id)`, [d.ids]);
      return J({ count: r.rowCount });
    }

    case "POST keys/generate": {
      const d = z.object({
        productId: uuid, quantity: z.number().int().min(1).max(5000),
        prefix: z.string().regex(/^[A-Za-z0-9]{0,8}$/).default("").transform(s => s.toUpperCase()),
        charset: z.enum(["safe", "alnum", "custom"]).default("safe"),
        custom: z.string().regex(/^[A-Za-z0-9]*$/).default("").transform(s => [...new Set(s.toUpperCase())].join("")),
        expiresAt: date, maxRedemptions: z.number().int().min(1).max(1000).default(1), status: z.enum(["active", "disabled"]).default("active"),
      }).parse(body);
      const alpha = d.charset === "safe" ? "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" : d.charset === "alnum" ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789" : d.custom;
      if (alpha.length < 10) return J({ error: "Use at least 10 different characters" }, 400);
      const made = new Set<string>();
      for (let round = 0; round < 5 && made.size < d.quantity; round++) {
        const batch = new Set<string>();
        while (made.size + batch.size < d.quantity) batch.add(d.prefix + randomFrom(alpha, 16 - d.prefix.length)); // total length is always 16
        const { rows } = await pool.query(
          `INSERT INTO redeem_keys (code, product_id, status, expires_at, max_redemptions, created_by)
           SELECT c, $2, $3, $4, $5, $6 FROM unnest($1::text[]) c ON CONFLICT (code) DO NOTHING RETURNING code`,
          [[...batch], d.productId, d.status, d.expiresAt, d.maxRedemptions, admin.id]);
        rows.forEach(r => made.add(r.code));
      }
      return J({ count: made.size, codes: [...made].map(fmt) }, 201);
    }
    case "GET keys": return J({ rows: (await pool.query(KEYS_SQL, keyArgs(url, 200))).rows });
    case "GET keys/export": {
      const { rows } = await pool.query(KEYS_SQL, keyArgs(url, 100000));
      const out = [["Code", "Product", "Status", "Created", "Expires", "Redeemed by", "Redeemed at"].map(csvCell).join(",")];
      for (const r of rows) out.push([fmt(r.code), r.product, r.state, r.created_at?.toISOString(), r.expires_at?.toISOString(), r.redeemed_by, r.redeemed_at?.toISOString()].map(csvCell).join(","));
      return new NextResponse(out.join("\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="keys.csv"' } });
    }
    case "POST keys/status": {
      const d = ids.extend({ status: z.enum(["active", "disabled"]) }).parse(body);
      const r = await pool.query(`UPDATE redeem_keys SET status = $2 WHERE id = ANY($1)`, [d.ids, d.status]);
      return J({ count: r.rowCount });
    }
    case "POST keys/delete": { // unused keys only
      const r = await pool.query(`DELETE FROM redeem_keys WHERE id = ANY($1) AND redeemed_count = 0`, [ids.parse(body).ids]);
      return J({ count: r.rowCount });
    }

    case "GET customers": {
      const q = url.searchParams.get("q")?.trim();
      const { rows } = await pool.query(
        `SELECT u.id, u.username, u.email, u.status, u.created_at, u.last_login_at,
                (SELECT count(*)::int FROM orders o WHERE o.user_id = u.id) AS orders,
                (SELECT count(*)::int FROM account_replacements a WHERE a.user_id = u.id) AS replacements
           FROM users u WHERE $1::text IS NULL OR u.username ILIKE $1 OR u.email ILIKE $1 ORDER BY u.created_at DESC LIMIT 200`,
        [q ? `%${q.replace(/[%_\\]/g, "")}%` : null]);
      return J({ rows });
    }
    case "POST customers/status": {
      const d = z.object({ id: uuid, status: z.enum(["active", "suspended"]) }).parse(body);
      await pool.query(`UPDATE users SET status = $2 WHERE id = $1`, [d.id, d.status]);
      if (d.status === "suspended") await pool.query(`DELETE FROM sessions WHERE user_id = $1`, [d.id]);
      return J({ ok: true });
    }
    case "POST customers/reset-sessions": {
      await pool.query(`DELETE FROM sessions WHERE user_id = $1`, [z.object({ id: uuid }).parse(body).id]);
      return J({ ok: true });
    }
    case "GET orders": {
      const { rows } = await pool.query(
        `SELECT o.id, o.created_at, o.delivery_status, u.username, p.name AS product,
                (SELECT k.code FROM redemptions r JOIN redeem_keys k ON k.id = r.key_id WHERE r.order_id = o.id) AS key_code,
                (SELECT count(*)::int FROM account_replacements a WHERE a.order_id = o.id) AS replacements
           FROM orders o JOIN users u ON u.id = o.user_id JOIN products p ON p.id = o.product_id ORDER BY o.created_at DESC LIMIT 200`);
      return J({ rows });
    }
    case "GET alerts":
      return J({ rows: (await pool.query(`SELECT title, body, created_at FROM notifications WHERE audience = 'admin' ORDER BY created_at DESC LIMIT 50`)).rows });
  }
  return J({ error: "Not found" }, 404);
}

async function handle(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/"), method = req.method;
  if (method !== "GET" && !sameOrigin(req)) return J({ error: "Bad origin" }, 403);

  if (method === "POST" && path === "login") {
    const b = z.object({ email: z.string().email(), password: z.string().max(128) }).safeParse(await req.json().catch(() => null));
    if (!b.success) return J({ error: "Invalid request" }, 400);
    const r = await adminLogin(b.data.email, b.data.password, req);
    if (r === "locked") return J({ error: "Too many attempts. Try again in 15 minutes." }, 429);
    return r ? J({ ok: true }) : J({ error: "Invalid credentials" }, 401);
  }
  if (method === "POST" && path === "logout") { await adminLogout(); return J({ ok: true }); }

  const admin = await getAdmin();
  if (!admin) return J({ error: "Unauthorized" }, 401);
  if (method !== "GET" && admin.role === "support") return J({ error: "Your role is read-only" }, 403);
  const body = method === "GET" ? {} : await req.json().catch(() => ({}));

  try {
    const res = await route(method, path, req, body, admin);
    if (method !== "GET" && res.status < 400) await audit(admin.id, path, redact(body), clientIp(req));
    return res;
  } catch (e: any) {
    if (e instanceof z.ZodError) return J({ error: `${e.issues[0].path.join(".") || "Input"}: ${e.issues[0].message}` }, 400);
    if (e.code === "23505") return J({ error: "That already exists" }, 409);
    if (e.code === "23503") return J({ error: "That item is in use or no longer exists. Disable it instead of deleting." }, 409);
    console.error("admin api", path, e);
    return J({ error: "Server error" }, 500);
  }
}
export { handle as GET, handle as POST };
