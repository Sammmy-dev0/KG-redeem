import { NextResponse } from "next/server";
import argon2 from "argon2";
import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { pool } from "@/lib/db";
import { sameOrigin, clientIp } from "@/lib/auth";
import {
  ALLOWED_ADMIN_EMAIL,
  getAdmin,
  adminLogin,
  adminLogout,
  audit,
  refreshAdminSession,
  verifyAdmin2FA,
  type Admin,
} from "@/lib/admin";
import {
  decrypt,
  encrypt,
  formatKeyCode,
  hmac,
  normalizeCode,
  randomFrom,
  SAFE_ALPHABET,
  serializePayload,
  sha256,
} from "@/lib/crypto";
import {
  getAdminDiscordWebhookUrl,
  isValidDiscordWebhookUrl,
  maskWebhookUrl,
  sendAdminDiscordAlert,
} from "@/lib/adminSecurity";
import {
  buildOtpAuthUrl,
  generateBackupCodes,
  generateTotpQrDataUrl,
  generateTotpSecret,
  verifyTotpCode,
} from "@/lib/totp";
import { sanitizeRichHtml } from "@/lib/delivery";
import { normalizePayloadForHash, parseStockLines } from "@/lib/stockParse";
import { logStockHistory } from "@/lib/notify";
import {
  editorTreeSchema,
  ensureSystemPages,
  getDefaultDashboardHeroTree,
  getDefaultHomeTree,
  getDefaultLegalTree,
  invalidateSitePagesCache,
} from "@/lib/editor";
import {
  ensureSiteThemeColumn,
  getSiteSettings,
  invalidateSiteSettingsCache,
  normalizeSiteTheme,
} from "@/lib/settings";
import {
  ensureProductPurchaseSchema,
  invalidateProductsCache,
  normalizePurchaseUrl,
} from "@/lib/products";
import { getRequestOrigin } from "@/lib/discord";
import {
  buildDiscordPosterPayload,
  ensureDiscordPosterSchema,
  postDiscordPosterWebhook,
} from "@/lib/discordPoster";
import {
  buildTicketPanelPayload,
  discordRest,
  ensureDiscordTicketsSchema,
  fetchAllChannelMessages,
  getDiscordTicketConfig,
  invalidateDiscordBotCache,
  renderTranscriptHtml,
  saveBotCredentials,
  sendDiscordFileMessage,
  sendInteractiveViaWebhookUrl,
  type DiscordTicketPanel,
} from "@/lib/discordBot";
import {
  buildDiscordGiveawayPayload,
  ensureGiveawaysSchema,
  finalizeExpiredGiveaways,
  finalizeGiveaway,
  type GiveawayRow,
  rerollGiveawayWinner,
  updateDiscordGiveawayMessage,
} from "@/lib/giveaways";
import {
  attachmentInputSchema,
  fetchTicketMessages,
  getAdminAuthorLabel,
  MAX_ATTACHMENTS_PER_MSG,
  parseAttachmentsInput,
  saveMessageAttachments,
  SUPPORT_STATUS_LABELS,
  SUPPORT_STATUSES,
} from "@/lib/support";
import { generateNfTokenFromRaw } from "@/lib/nftoken";
import {
  ensureDiscordPurgeSchema,
  executeChannelPurge,
  getOrCreatePurgeCronSecret,
  rotatePurgeCronSecret,
  type DiscordPurgeRule,
} from "@/lib/discordPurge";

const J = (d: unknown, status = 200) => NextResponse.json(d, { status });
const uuid = z.string().uuid();
const ids = z.object({ ids: z.array(uuid).min(1).max(5000) });
const date = z
  .union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)])
  .nullish()
  .transform((v) => v || null);

const csvCell = (v: unknown) => {
  let s = String(v ?? "");
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};

const redact = (b: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(b ?? {}).filter(
      ([k]) =>
        ![
          "payload",
          "csv",
          "password",
          "currentPassword",
          "newPassword",
          "confirmPassword",
          "code",
          "webhookUrl",
          "manualKey",
          "dataUrl",
          "attachments",
          "email",
          "accessKey",
          "botToken",
          "publicKey",
          "cookieText",
          "nfCookie",
          "nfTokenUrl",
          "items",
          "entries",
        ].includes(k)
    )
  );

const productSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).nullish(),
  category: z.string().max(50).nullish(),
  logo_url: z
    .union([z.literal(""), z.string().regex(/^(\/api\/assets\/[0-9a-f-]+|https?:\/\/\S+)$/).max(500)])
    .nullish(),
  price_cents: z.number().int().min(0).nullish(),
  visible: z.boolean().default(true),
  available: z.boolean().default(true),
  daily_replacement_limit: z.number().int().min(0).max(50).default(10),
  transferable: z.boolean().default(false),
  transfer_rules: z.string().max(300).nullish(),
  delivery_instructions: z
    .string()
    .max(15000)
    .nullish()
    .transform((v) => (v ? sanitizeRichHtml(v) : null)),
  delivery_order: z.enum(["fifo", "lifo", "random"]).default("fifo"),
  low_stock_threshold: z.number().int().min(0).max(500).default(5),
  purchase_url: z
    .string()
    .max(500)
    .nullish()
    .transform((v, ctx) => {
      if (v === undefined) return undefined;
      try {
        return normalizePurchaseUrl(v);
      } catch (err) {
        ctx.addIssue({ code: "custom", message: (err as Error).message });
        return z.NEVER;
      }
    }),
  walkthrough_android_url: z
    .union([z.literal(""), z.string().regex(/^https?:\/\/\S+$/i).max(500)])
    .nullish(),
  walkthrough_ios_url: z
    .union([z.literal(""), z.string().regex(/^https?:\/\/\S+$/i).max(500)])
    .nullish(),
});

const KEYS_BASE_SQL = `SELECT * FROM (
  SELECT k.id, k.code, k.product_id, p.name AS product, k.created_at, k.expires_at, k.redeemed_count, k.max_redemptions,
    CASE WHEN k.status = 'disabled' THEN 'disabled'
         WHEN k.redeemed_count >= k.max_redemptions THEN 'redeemed'
         WHEN k.status = 'expired' OR k.expires_at <= now() THEN 'expired' ELSE 'active' END AS state,
    (SELECT string_agg(u.username, ', ') FROM redemptions r JOIN users u ON u.id = r.user_id WHERE r.key_id = k.id) AS redeemed_by,
    (SELECT max(r.created_at) FROM redemptions r WHERE r.key_id = k.id) AS redeemed_at
  FROM redeem_keys k JOIN products p ON p.id = k.product_id) t
  WHERE ($1::text IS NULL OR state = $1) AND ($2::uuid IS NULL OR product_id = $2) AND ($3::text IS NULL OR code LIKE $3)`;

const KEYS_SQL = `${KEYS_BASE_SQL} ORDER BY created_at DESC LIMIT $4`;

const keyFilterArgs = (u: URL) => [
  u.searchParams.get("state") || null,
  u.searchParams.get("product") || null,
  u.searchParams.get("q") ? `%${u.searchParams.get("q")!.toUpperCase().replace(/[^A-Z0-9]/g, "")}%` : null,
];

const keyArgs = (u: URL, limit: number) => [...keyFilterArgs(u), limit];

const parsePage = (u: URL, param = "page", defaultSize = 20) => {
  const page = Math.max(1, Number(u.searchParams.get(param)) || 1);
  const pageSize = Math.min(250, Math.max(1, Number(u.searchParams.get("pageSize")) || defaultSize));
  return { page, pageSize, offset: (page - 1) * pageSize };
};

function buildPayloadFromBody(b: {
  payload?: string | null;
  email?: string | null;
  username?: string | null;
  password?: string | null;
  accessKey?: string | null;
  nfCookie?: string | null;
  nfTokenUrl?: string | null;
  notes?: string | null;
}) {
  if (b.email || b.username || b.password || b.accessKey || b.nfCookie || b.nfTokenUrl) {
    return serializePayload({
      ...(b.email ? { email: b.email.trim() } : {}),
      ...(b.username ? { username: b.username.trim() } : {}),
      ...(b.password ? { password: b.password } : {}),
      ...(b.accessKey ? { accessKey: b.accessKey.trim() } : {}),
      ...(b.nfCookie ? { nfCookie: b.nfCookie.trim() } : {}),
      ...(b.nfTokenUrl ? { nfTokenUrl: b.nfTokenUrl.trim() } : {}),
      ...(b.notes ? { notes: b.notes.trim() } : {}),
    });
  }
  if (b.payload && b.payload.trim()) return serializePayload(b.payload);
  return null;
}

async function route(method: string, path: string, req: Request, body: Record<string, unknown>, admin: Admin) {
  const url = new URL(req.url);

  switch (`${method} ${path}`) {
    case "GET me":
      await refreshAdminSession(req);
      return J({ admin });

    case "GET stats": {
      await refreshAdminSession(req);
      const rp = parsePage(url, "recentPage", 20);
      const [{ rows: [s] }, { rows: recent }, { rows: [rc] }] = await Promise.all([
        pool.query(`SELECT
        (SELECT count(*) FROM users)::int customers,
        (SELECT count(*) FROM redeem_keys)::int keys_total,
        (SELECT count(*) FROM redeem_keys WHERE status = 'active' AND redeemed_count < max_redemptions AND (expires_at IS NULL OR expires_at > now()))::int keys_available,
        (SELECT count(*) FROM redeem_keys WHERE redeemed_count > 0)::int keys_redeemed,
        (SELECT count(*) FROM redeem_keys WHERE redeemed_count = 0 AND (status = 'expired' OR expires_at <= now()))::int keys_expired,
        (SELECT count(*) FROM inventory)::int stock_total,
        (SELECT count(*) FROM inventory WHERE status = 'available' AND (expires_at IS NULL OR expires_at > now()))::int stock_available,
        (SELECT count(*) FROM orders WHERE delivery_status = 'delivered')::int delivered,
        (SELECT count(*) FROM redemptions WHERE created_at >= date_trunc('day', now()))::int redeemed_today,
        (SELECT count(*) FROM support_tickets WHERE status <> 'closed')::int open_tickets`),
        pool.query(
          `SELECT u.username, p.name AS product, r.created_at
             FROM redemptions r
             JOIN users u ON u.id = r.user_id
             JOIN orders o ON o.id = r.order_id
             JOIN products p ON p.id = o.product_id
            ORDER BY r.created_at DESC
            LIMIT $1 OFFSET $2`,
          [rp.pageSize, rp.offset]
        ),
        pool.query(`SELECT count(*)::int AS total FROM redemptions`),
      ]);
      return J({
        ...s,
        recent,
        recentTotal: rc?.total ?? recent.length,
        recentPage: rp.page,
        recentPageSize: rp.pageSize,
      });
    }

    case "POST upload": {
      const d = z.object({ dataUrl: z.string().min(10).max(6_000_000) }).parse(body);
      const m = d.dataUrl.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
      if (!m) return J({ error: "Image must be PNG, JPEG, WebP, or GIF." }, 400);
      const buf = Buffer.from(m[2], "base64");
      if (buf.length === 0 || buf.length > 4 * 1024 * 1024) return J({ error: "Image must be under 4 MB." }, 400);
      const {
        rows: [asset],
      } = await pool.query(`INSERT INTO uploaded_assets (mime_type, data) VALUES ($1, $2) RETURNING id`, [m[1], buf]);
      return J({ url: `/api/assets/${asset.id}` }, 201);
    }

    case "GET products": {
      await ensureProductPurchaseSchema();
      const { rows } = await pool.query(
        `SELECT p.*,
                count(i.id) FILTER (WHERE i.status = 'available' AND (i.expires_at IS NULL OR i.expires_at > now()))::int AS stock_available,
                count(i.id) FILTER (WHERE i.status = 'assigned')::int AS stock_assigned,
                count(i.id) FILTER (WHERE i.status = 'disabled')::int AS stock_disabled,
                count(i.id) FILTER (WHERE i.status = 'expired' OR (i.status = 'available' AND i.expires_at <= now()))::int AS stock_expired,
                count(i.id)::int AS stock_total
           FROM products p
           LEFT JOIN inventory i ON i.product_id = p.id
          GROUP BY p.id
          ORDER BY p.created_at DESC`
      );
      return J({ products: rows });
    }

    case "POST products": {
      await ensureProductPurchaseSchema();
      const d = productSchema.parse(body);
      const baseSlug = d.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "product";
      const slug = `${baseSlug}-${randomFrom("0123456789abcdef", 4).toLowerCase()}`;
      const {
        rows: [p],
      } = await pool.query(
        `INSERT INTO products (slug, name, description, category, logo_url, price_cents, visible, available, daily_replacement_limit, transferable, transfer_rules, delivery_instructions, delivery_order, low_stock_threshold, purchase_url, walkthrough_android_url, walkthrough_ios_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id`,
        [
          slug,
          d.name,
          d.description || null,
          d.category || null,
          d.logo_url || null,
          d.price_cents ?? null,
          d.visible,
          d.available,
          d.daily_replacement_limit,
          d.transferable,
          d.transfer_rules || null,
          d.delivery_instructions || null,
          d.delivery_order,
          d.low_stock_threshold,
          d.purchase_url ?? null,
          d.walkthrough_android_url || null,
          d.walkthrough_ios_url || null,
        ]
      );
      await invalidateProductsCache();
      return J({ id: p.id }, 201);
    }

    case "POST products/update": {
      await ensureProductPurchaseSchema();
      const { id, ...rest } = productSchema.partial().extend({ id: uuid }).parse(body);
      const sets = Object.entries(rest)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, v === "" ? null : v] as const);
      if (!sets.length) return J({ error: "Nothing to update" }, 400);
      await pool.query(
        `UPDATE products SET ${sets.map(([k], i) => `${k} = $${i + 2}`).join(", ")} WHERE id = $1`,
        [id, ...sets.map(([, v]) => v)]
      );
      await invalidateProductsCache();
      return J({ ok: true });
    }

    case "POST products/delete": {
      const { id } = z.object({ id: uuid }).parse(body);
      await pool.query(`DELETE FROM products WHERE id = $1`, [id]);
      await invalidateProductsCache();
      return J({ ok: true });
    }

    case "GET stock": {
      const p = url.searchParams;
      const qRaw = p.get("q")?.trim() || null;
      const q = qRaw ? qRaw.replace(/[%_\\]/g, "") : null;
      const prodFilter = p.get("product") || null;
      const statusFilter = p.get("status") || null;
      const pg = parsePage(url, "page", 20);
      const [{ rows }, { rows: [cnt] }, { rows: summary }] = await Promise.all([
        pool.query(
          `SELECT i.id, i.product_id, pr.name AS product, i.status, i.instructions, i.notices, i.expires_at, i.created_at, i.assigned_at, u.username AS assigned_to
             FROM inventory i
             JOIN products pr ON pr.id = i.product_id
             LEFT JOIN users u ON u.id = i.assigned_to
            WHERE ($1::uuid IS NULL OR i.product_id = $1)
              AND ($2::text IS NULL OR i.status = $2)
              AND (
                $3::text IS NULL
                OR i.id::text ILIKE $3 || '%'
                OR pr.name ILIKE '%' || $3 || '%'
                OR COALESCE(u.username, '') ILIKE '%' || $3 || '%'
                OR COALESCE(i.instructions, '') ILIKE '%' || $3 || '%'
              )
            ORDER BY i.created_at DESC
            LIMIT $4 OFFSET $5`,
          [prodFilter, statusFilter, q, pg.pageSize, pg.offset]
        ),
        pool.query(
          `SELECT count(*)::int AS total
             FROM inventory i
             JOIN products pr ON pr.id = i.product_id
             LEFT JOIN users u ON u.id = i.assigned_to
            WHERE ($1::uuid IS NULL OR i.product_id = $1)
              AND ($2::text IS NULL OR i.status = $2)
              AND (
                $3::text IS NULL
                OR i.id::text ILIKE $3 || '%'
                OR pr.name ILIKE '%' || $3 || '%'
                OR COALESCE(u.username, '') ILIKE '%' || $3 || '%'
                OR COALESCE(i.instructions, '') ILIKE '%' || $3 || '%'
              )`,
          [prodFilter, statusFilter, q]
        ),
        pool.query(
          `SELECT p.id, p.name, p.low_stock_threshold, p.delivery_order,
                  count(i.id) FILTER (WHERE i.status = 'available' AND (i.expires_at IS NULL OR i.expires_at > now()))::int AS available,
                  count(i.id) FILTER (WHERE i.status = 'assigned')::int AS sold,
                  count(i.id) FILTER (WHERE i.status = 'disabled')::int AS disabled,
                  count(i.id) FILTER (WHERE i.status = 'expired' OR (i.status = 'available' AND i.expires_at <= now()))::int AS expired,
                  count(i.id)::int AS total
             FROM products p
             LEFT JOIN inventory i ON i.product_id = p.id
            GROUP BY p.id
            ORDER BY p.name ASC`
        ),
      ]);
      return J({ rows, summary, total: cnt?.total ?? rows.length, page: pg.page, pageSize: pg.pageSize });
    }

    case "GET stock/history": {
      const pid = url.searchParams.get("product") || null;
      const { rows } = await pool.query(
        `SELECT h.id, h.product_id, pr.name AS product, h.inventory_id, h.action, h.delta, h.details, h.created_at, au.email AS admin_email
           FROM stock_history h
           JOIN products pr ON pr.id = h.product_id
           LEFT JOIN admin_users au ON au.id = h.admin_id
          WHERE ($1::uuid IS NULL OR h.product_id = $1)
          ORDER BY h.created_at DESC
          LIMIT 150`,
        [pid ? uuid.parse(pid) : null]
      );
      return J({ rows });
    }

    case "POST stock/history/delete": {
      const d = z
        .object({
          ids: z.array(z.coerce.number().int().positive()).min(1).max(1000).optional(),
          clearAll: z.boolean().optional(),
          productId: uuid.nullish(),
        })
        .refine((v) => (v.ids && v.ids.length > 0) || v.clearAll, {
          message: "Provide history IDs or clearAll",
        })
        .parse(body);

      if (d.clearAll) {
        const r = await pool.query(
          `DELETE FROM stock_history WHERE ($1::uuid IS NULL OR product_id = $1::uuid)`,
          [d.productId ?? null]
        );
        return J({ count: r.rowCount ?? 0 });
      }

      const r = await pool.query(`DELETE FROM stock_history WHERE id = ANY($1::bigint[])`, [d.ids]);
      return J({ count: r.rowCount ?? 0 });
    }

    case "GET stock/export": {
      const p = url.searchParams;
      const qRaw = p.get("q")?.trim() || null;
      const { rows } = await pool.query(
        `SELECT i.id, pr.name AS product, i.status, u.username AS assigned_to, i.assigned_at, i.expires_at, i.instructions, i.notices, i.created_at
           FROM inventory i
           JOIN products pr ON pr.id = i.product_id
           LEFT JOIN users u ON u.id = i.assigned_to
          WHERE ($1::uuid IS NULL OR i.product_id = $1)
            AND ($2::text IS NULL OR i.status = $2)
            AND (
              $3::text IS NULL
              OR i.id::text ILIKE $3 || '%'
              OR pr.name ILIKE '%' || $3 || '%'
              OR COALESCE(u.username, '') ILIKE '%' || $3 || '%'
            )
          ORDER BY i.created_at DESC
          LIMIT 10000`,
        [p.get("product") || null, p.get("status") || null, qRaw ? qRaw.replace(/[%_\\]/g, "") : null]
      );
      const csv =
        "ID,Product,Status,Assigned To,Assigned At,Expires At,Instructions,Notices,Created At\n" +
        rows
          .map((r) =>
            [
              r.id,
              r.product,
              r.status,
              r.assigned_to ?? "",
              r.assigned_at ?? "",
              r.expires_at ?? "",
              r.instructions ?? "",
              r.notices ?? "",
              r.created_at,
            ]
              .map(csvCell)
              .join(",")
          )
          .join("\n");
      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="stock-export-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    case "POST stock/check-duplicates": {
      const d = z.object({ productId: uuid, raw: z.string().max(2_000_000) }).parse(body);
      const parsed = parseStockLines(d.raw);
      let existingDuplicates = 0;
      if (parsed.uniqueRows.length > 0) {
        const hashes = parsed.uniqueRows.map((r) => hmac(r.normalizedForHash));
        const { rows: matches } = await pool.query(
          `SELECT DISTINCT payload_hash FROM inventory WHERE product_id = $1 AND payload_hash = ANY($2)`,
          [d.productId, hashes]
        );
        existingDuplicates = matches.length;
      }
      return J({
        totalNonEmpty: parsed.uniqueRows.length + parsed.inBatchDuplicates + parsed.invalidLines.length,
        uniqueCount: parsed.uniqueRows.length,
        inBatchDuplicates: parsed.inBatchDuplicates,
        existingDuplicates,
        netNewCount: Math.max(0, parsed.uniqueRows.length - existingDuplicates),
        invalidCount: parsed.invalidLines.length,
        invalidSample: parsed.invalidLines.slice(0, 5),
      });
    }

    case "POST stock/add": {
      const d = z
        .object({
          productId: uuid,
          payload: z.string().max(2000).nullish(),
          email: z.string().max(254).nullish(),
          username: z.string().max(120).nullish(),
          password: z.string().max(254).nullish(),
          accessKey: z.string().max(500).nullish(),
          nfCookie: z.string().max(15000).nullish(),
          nfTokenUrl: z
            .union([z.literal(""), z.string().regex(/^https?:\/\/(?:www\.)?netflix\.com\/\?nftoken=\S+$/i).max(1000)])
            .nullish(),
          notes: z.string().max(500).nullish(),
          instructions: z.string().max(1000).nullish(),
          notices: z.string().max(1000).nullish(),
          expiresAt: date,
          allowDuplicates: z.boolean().default(false),
        })
        .parse(body);
      const serialized = buildPayloadFromBody(d);
      if (!serialized) return J({ error: "Provide credentials or a license key." }, 400);
      const pHash = hmac(normalizePayloadForHash(serialized));
      if (!d.allowDuplicates) {
        const dup = await pool.query(
          `SELECT 1 FROM inventory WHERE product_id = $1 AND payload_hash = $2 LIMIT 1`,
          [d.productId, pHash]
        );
        if (dup.rowCount) {
          return J({ error: "Duplicate key or credentials already exist for this product." }, 409);
        }
      }
      const {
        rows: [inserted],
      } = await pool.query(
        `INSERT INTO inventory (product_id, payload_enc, payload_hash, instructions, notices, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [d.productId, encrypt(serialized), pHash, d.instructions || null, d.notices || null, d.expiresAt]
      );
      await logStockHistory(pool, {
        productId: d.productId,
        inventoryId: inserted.id,
        adminId: admin.id,
        action: "added",
        delta: 1,
        details: "Single stock item added",
      });
      await invalidateProductsCache();
      return J({ ok: true, id: inserted.id }, 201);
    }

    case "POST stock/bulk": {
      const d = z
        .object({
          productId: uuid,
          csv: z.string().max(2_000_000),
          skipDuplicates: z.boolean().default(true),
        })
        .parse(body);
      const parsed = parseStockLines(d.csv);
      if (!parsed.uniqueRows.length) {
        return J({ error: "Provide 1 to 5,000 valid rows" }, 400);
      }
      if (parsed.uniqueRows.length > 5000) {
        return J({ error: "Provide 1 to 5,000 rows per import" }, 400);
      }

      const db = await pool.connect();
      let insertedCount = 0;
      let existingDuplicates = 0;
      try {
        await db.query("BEGIN");
        const hashedRows = parsed.uniqueRows.map((row) => ({
          ...row,
          hashBuf: hmac(row.normalizedForHash),
        }));

        const existingSet = new Set<string>();
        if (d.skipDuplicates) {
          const { rows: matches } = await db.query(
            `SELECT DISTINCT payload_hash FROM inventory WHERE product_id = $1 AND payload_hash = ANY($2)`,
            [d.productId, hashedRows.map((r) => r.hashBuf)]
          );
          for (const m of matches) {
            if (Buffer.isBuffer(m.payload_hash)) existingSet.add(m.payload_hash.toString("hex"));
          }
        }

        for (const r of hashedRows) {
          if (d.skipDuplicates && existingSet.has(r.hashBuf.toString("hex"))) {
            existingDuplicates++;
            continue;
          }
          await db.query(
            `INSERT INTO inventory (product_id, payload_enc, payload_hash, instructions, notices, expires_at)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [d.productId, encrypt(r.serialized), r.hashBuf, r.instructions, r.notices, r.expiresAt]
          );
          insertedCount++;
        }

        if (insertedCount > 0) {
          await logStockHistory(db, {
            productId: d.productId,
            adminId: admin.id,
            action: "bulk_added",
            delta: insertedCount,
            details: `Bulk imported ${insertedCount} item(s) (${parsed.inBatchDuplicates + existingDuplicates} duplicate(s) skipped)`,
          });
        }
        await db.query("COMMIT");
      } catch (e: unknown) {
        await db.query("ROLLBACK");
        return J({ error: (e as Error).message }, 400);
      } finally {
        db.release();
      }
      if (insertedCount > 0) await invalidateProductsCache();
      return J(
        {
          added: insertedCount,
          skippedDuplicates: parsed.inBatchDuplicates + existingDuplicates,
          inBatchDuplicates: parsed.inBatchDuplicates,
          existingDuplicates,
          invalidCount: parsed.invalidLines.length,
        },
        201
      );
    }

    case "POST stock/replace": {
      const d = z
        .object({
          productId: uuid,
          raw: z.string().max(2_000_000),
          skipDuplicates: z.boolean().default(true),
          mode: z.enum(["disable_old", "delete_unused"]).default("disable_old"),
        })
        .parse(body);
      const parsed = parseStockLines(d.raw);
      if (!parsed.uniqueRows.length) return J({ error: "Provide 1 to 5,000 valid replacement rows" }, 400);
      if (parsed.uniqueRows.length > 5000) return J({ error: "Provide 1 to 5,000 rows per replace" }, 400);

      const db = await pool.connect();
      let retiredCount = 0;
      let insertedCount = 0;
      let existingDuplicates = 0;
      try {
        await db.query("BEGIN");

        if (d.mode === "delete_unused") {
          const del = await db.query(
            `DELETE FROM inventory i
              WHERE i.product_id = $1
                AND i.status = 'available'
                AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.inventory_id = i.id)
                AND NOT EXISTS (SELECT 1 FROM account_replacements a WHERE a.old_inventory_id = i.id OR a.new_inventory_id = i.id)`,
            [d.productId]
          );
          const fallbackDisable = await db.query(
            `UPDATE inventory SET status = 'disabled' WHERE product_id = $1 AND status = 'available'`,
            [d.productId]
          );
          retiredCount = (del.rowCount ?? 0) + (fallbackDisable.rowCount ?? 0);
        } else {
          const dis = await db.query(
            `UPDATE inventory SET status = 'disabled' WHERE product_id = $1 AND status = 'available'`,
            [d.productId]
          );
          retiredCount = dis.rowCount ?? 0;
        }

        const hashedRows = parsed.uniqueRows.map((row) => ({
          ...row,
          hashBuf: hmac(row.normalizedForHash),
        }));

        const existingSet = new Set<string>();
        if (d.skipDuplicates) {
          const { rows: matches } = await db.query(
            `SELECT DISTINCT payload_hash FROM inventory WHERE product_id = $1 AND status IN ('available', 'assigned') AND payload_hash = ANY($2)`,
            [d.productId, hashedRows.map((r) => r.hashBuf)]
          );
          for (const m of matches) {
            if (Buffer.isBuffer(m.payload_hash)) existingSet.add(m.payload_hash.toString("hex"));
          }
        }

        for (const r of hashedRows) {
          if (d.skipDuplicates && existingSet.has(r.hashBuf.toString("hex"))) {
            existingDuplicates++;
            continue;
          }
          await db.query(
            `INSERT INTO inventory (product_id, payload_enc, payload_hash, instructions, notices, expires_at)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [d.productId, encrypt(r.serialized), r.hashBuf, r.instructions, r.notices, r.expiresAt]
          );
          insertedCount++;
        }

        await logStockHistory(db, {
          productId: d.productId,
          adminId: admin.id,
          action: "replaced",
          delta: insertedCount - retiredCount,
          details: `Replaced ${retiredCount} available item(s) with ${insertedCount} new item(s) (${d.mode === "delete_unused" ? "unused removed" : "old disabled"})`,
        });

        await db.query("COMMIT");
      } catch (e: unknown) {
        await db.query("ROLLBACK");
        return J({ error: (e as Error).message }, 400);
      } finally {
        db.release();
      }

      return J({
        retiredCount,
        added: insertedCount,
        skippedDuplicates: parsed.inBatchDuplicates + existingDuplicates,
        inBatchDuplicates: parsed.inBatchDuplicates,
        existingDuplicates,
        invalidCount: parsed.invalidLines.length,
      });
    }

    case "POST stock/edit": {
      const d = z
        .object({
          id: uuid,
          payload: z.string().max(2000).nullish(),
          email: z.string().max(254).nullish(),
          password: z.string().max(254).nullish(),
          accessKey: z.string().max(500).nullish(),
          instructions: z.string().max(1000).nullish(),
          notices: z.string().max(1000).nullish(),
          expiresAt: date,
        })
        .parse(body);
      const serialized = buildPayloadFromBody(d);
      const pHash = serialized ? hmac(normalizePayloadForHash(serialized)) : null;
      const {
        rows: [updated],
      } = await pool.query(
        `UPDATE inventory
            SET payload_enc = COALESCE($2, payload_enc),
                payload_hash = COALESCE($3, payload_hash),
                instructions = CASE WHEN $4::text IS NULL THEN instructions ELSE NULLIF($4, '') END,
                notices = CASE WHEN $5::text IS NULL THEN notices ELSE NULLIF($5, '') END,
                expires_at = $6
          WHERE id = $1
          RETURNING product_id`,
        [
          d.id,
          serialized ? encrypt(serialized) : null,
          pHash,
          d.instructions === undefined ? null : d.instructions ?? "",
          d.notices === undefined ? null : d.notices ?? "",
          d.expiresAt,
        ]
      );
      if (updated) {
        await logStockHistory(pool, {
          productId: updated.product_id,
          inventoryId: d.id,
          adminId: admin.id,
          action: "edited",
          delta: 0,
          details: serialized ? "Updated credentials and metadata" : "Updated metadata/expiry",
        });
      }
      return J({ ok: true });
    }

    case "POST stock/status": {
      const d = ids.extend({ status: z.enum(["available", "disabled", "expired"]) }).parse(body);
      const r = await pool.query(
        `UPDATE inventory SET status = $2 WHERE id = ANY($1) AND status IN ('available','disabled','expired') RETURNING product_id`,
        [d.ids, d.status]
      );
      const byProd = new Map<string, number>();
      for (const row of r.rows) {
        byProd.set(row.product_id, (byProd.get(row.product_id) ?? 0) + 1);
      }
      for (const [productId, count] of byProd) {
        await logStockHistory(pool, {
          productId,
          adminId: admin.id,
          action: `status_${d.status}`,
          delta: 0,
          details: `Marked ${count} item(s) as ${d.status}`,
        });
      }
      return J({ count: r.rowCount });
    }

    case "POST stock/bulk-delete-amount": {
      const d = z
        .object({
          productId: uuid,
          amount: z.number().int().min(1).max(50000),
          scope: z.enum(["available", "disabled", "expired", "unused"]).default("available"),
          order: z.enum(["oldest", "newest"]).default("oldest"),
        })
        .parse(body);

      const scopeSql =
        d.scope === "available"
          ? `i.status = 'available' AND (i.expires_at IS NULL OR i.expires_at > now())`
          : d.scope === "disabled"
            ? `i.status = 'disabled'`
            : d.scope === "expired"
              ? `(i.status = 'expired' OR (i.status = 'available' AND i.expires_at <= now()))`
              : `i.status <> 'assigned'`;

      const orderDir = d.order === "newest" ? "DESC" : "ASC";

      const db = await pool.connect();
      let deleted = 0;
      try {
        await db.query("BEGIN");
        const { rows: targets } = await db.query(
          `SELECT i.id
             FROM inventory i
            WHERE i.product_id = $1
              AND ${scopeSql}
              AND i.status <> 'assigned'
              AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.inventory_id = i.id)
              AND NOT EXISTS (SELECT 1 FROM account_replacements a WHERE a.old_inventory_id = i.id OR a.new_inventory_id = i.id)
            ORDER BY i.created_at ${orderDir}
            LIMIT $2`,
          [d.productId, d.amount]
        );
        if (targets.length > 0) {
          const delRes = await db.query(`DELETE FROM inventory WHERE id = ANY($1::uuid[])`, [
            targets.map((t) => t.id),
          ]);
          deleted = delRes.rowCount ?? 0;
          if (deleted > 0) {
            await logStockHistory(db, {
              productId: d.productId,
              adminId: admin.id,
              action: "bulk_deleted",
              delta: -deleted,
              details: `Bulk deleted ${deleted} unused (${d.scope}, ${d.order} first) item(s)`,
            });
          }
        }
        await db.query("COMMIT");
      } catch (e) {
        await db.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        db.release();
      }
      return J({ count: deleted });
    }

    case "POST stock/delete": {
      const d = ids.parse(body);
      const r = await pool.query(
        `DELETE FROM inventory i
          WHERE i.id = ANY($1) AND i.status <> 'assigned'
            AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.inventory_id = i.id)
            AND NOT EXISTS (SELECT 1 FROM account_replacements a WHERE a.old_inventory_id = i.id OR a.new_inventory_id = i.id)
          RETURNING i.product_id`,
        [d.ids]
      );
      const byProd = new Map<string, number>();
      for (const row of r.rows) {
        byProd.set(row.product_id, (byProd.get(row.product_id) ?? 0) + 1);
      }
      for (const [productId, count] of byProd) {
        await logStockHistory(pool, {
          productId,
          adminId: admin.id,
          action: "deleted",
          delta: -count,
          details: `Deleted ${count} unused item(s)`,
        });
      }
      return J({ count: r.rowCount });
    }

    case "POST stock/bulk-delete-amount": {
      const d = z
        .object({
          productId: uuid,
          amount: z.number().int().min(1).max(50000),
          scope: z.enum(["available", "disabled", "expired", "unused"]).default("available"),
          order: z.enum(["oldest", "newest"]).default("oldest"),
        })
        .parse(body);

      const scopeSql =
        d.scope === "available"
          ? `i.status = 'available' AND (i.expires_at IS NULL OR i.expires_at > now())`
          : d.scope === "disabled"
            ? `i.status = 'disabled'`
            : d.scope === "expired"
              ? `(i.status = 'expired' OR (i.status = 'available' AND i.expires_at <= now()))`
              : `i.status <> 'assigned'`;

      const orderDir = d.order === "newest" ? "DESC" : "ASC";

      const db = await pool.connect();
      let deleted = 0;
      try {
        await db.query("BEGIN");
        const { rows: targets } = await db.query(
          `SELECT i.id
             FROM inventory i
            WHERE i.product_id = $1
              AND ${scopeSql}
              AND i.status <> 'assigned'
              AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.inventory_id = i.id)
              AND NOT EXISTS (SELECT 1 FROM account_replacements a WHERE a.old_inventory_id = i.id OR a.new_inventory_id = i.id)
            ORDER BY i.created_at ${orderDir}
            LIMIT $2`,
          [d.productId, d.amount]
        );
        if (targets.length > 0) {
          const delRes = await db.query(`DELETE FROM inventory WHERE id = ANY($1::uuid[])`, [
            targets.map((t) => t.id),
          ]);
          deleted = delRes.rowCount ?? 0;
          if (deleted > 0) {
            await logStockHistory(db, {
              productId: d.productId,
              adminId: admin.id,
              action: "bulk_deleted",
              delta: -deleted,
              details: `Bulk deleted ${deleted} unused (${d.scope}, ${d.order} first) item(s)`,
            });
          }
        }
        await db.query("COMMIT");
      } catch (e) {
        await db.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        db.release();
      }
      return J({ count: deleted });
    }

    case "POST keys/generate": {
      const d = z
        .object({
          productId: uuid,
          quantity: z.number().int().min(1).max(5000),
          length: z.number().int().min(8).max(32).default(16),
          prefix: z
            .string()
            .regex(/^[A-Za-z0-9]{0,8}$/)
            .default("")
            .transform((s) => s.toUpperCase()),
          charset: z.enum(["safe", "alnum", "custom"]).default("safe"),
          custom: z
            .string()
            .regex(/^[A-Za-z0-9]*$/)
            .default("")
            .transform((s) => [...new Set(s.toUpperCase())].join("")),
          expiresAt: date,
          maxRedemptions: z.number().int().min(1).max(1000).default(1),
          status: z.enum(["active", "disabled"]).default("active"),
        })
        .parse(body);
      if (d.prefix.length >= d.length) return J({ error: "Prefix must be shorter than key length" }, 400);
      const alpha =
        d.charset === "safe"
          ? SAFE_ALPHABET
          : d.charset === "alnum"
          ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
          : d.custom;
      if (alpha.length < 10) return J({ error: "Use at least 10 different characters" }, 400);

      const made = new Set<string>();
      for (let round = 0; round < 6 && made.size < d.quantity; round++) {
        const batch = new Set<string>();
        while (made.size + batch.size < d.quantity) {
          batch.add(d.prefix + randomFrom(alpha, d.length - d.prefix.length));
        }
        const { rows } = await pool.query(
          `INSERT INTO redeem_keys (code, product_id, status, expires_at, max_redemptions, created_by)
           SELECT c, $2, $3, $4, $5, $6 FROM unnest($1::text[]) c
           ON CONFLICT (code) DO NOTHING RETURNING code`,
          [[...batch], d.productId, d.status, d.expiresAt, d.maxRedemptions, admin.id]
        );
        rows.forEach((r) => made.add(r.code));
      }
      return J({ count: made.size, codes: [...made].map(formatKeyCode) }, 201);
    }

    case "GET keys": {
      const pg = parsePage(url, "page", 20);
      const args = keyFilterArgs(url);
      const [{ rows }, { rows: [cnt] }] = await Promise.all([
        pool.query(`${KEYS_BASE_SQL} ORDER BY created_at DESC LIMIT $4 OFFSET $5`, [...args, pg.pageSize, pg.offset]),
        pool.query(`SELECT count(*)::int AS total FROM (${KEYS_BASE_SQL}) cnt`, args),
      ]);
      return J({ rows, total: cnt?.total ?? rows.length, page: pg.page, pageSize: pg.pageSize });
    }

    case "GET keys/export": {
      const { rows } = await pool.query(KEYS_SQL, keyArgs(url, 100000));
      const out = [
        ["Code", "Product", "Status", "Created", "Expires", "Redeemed by", "Redeemed at"].map(csvCell).join(","),
      ];
      for (const r of rows) {
        out.push(
          [
            formatKeyCode(r.code),
            r.product,
            r.state,
            r.created_at?.toISOString(),
            r.expires_at?.toISOString(),
            r.redeemed_by,
            r.redeemed_at?.toISOString(),
          ]
            .map(csvCell)
            .join(",")
        );
      }
      return new NextResponse(out.join("\n"), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="keys.csv"',
        },
      });
    }

    case "POST keys/status": {
      const d = ids.extend({ status: z.enum(["active", "disabled"]) }).parse(body);
      const r = await pool.query(`UPDATE redeem_keys SET status = $2 WHERE id = ANY($1)`, [d.ids, d.status]);
      return J({ count: r.rowCount });
    }

    case "POST stock/bulk-delete-amount": {
      const d = z
        .object({
          productId: uuid,
          amount: z.number().int().min(1).max(50000),
          scope: z.enum(["available", "disabled", "expired", "unused"]).default("available"),
          order: z.enum(["oldest", "newest"]).default("oldest"),
        })
        .parse(body);

      const scopeSql =
        d.scope === "available"
          ? `i.status = 'available' AND (i.expires_at IS NULL OR i.expires_at > now())`
          : d.scope === "disabled"
            ? `i.status = 'disabled'`
            : d.scope === "expired"
              ? `(i.status = 'expired' OR (i.status = 'available' AND i.expires_at <= now()))`
              : `i.status <> 'assigned'`;

      const orderDir = d.order === "newest" ? "DESC" : "ASC";

      const db = await pool.connect();
      let deleted = 0;
      try {
        await db.query("BEGIN");
        const { rows: targets } = await db.query(
          `SELECT i.id
             FROM inventory i
            WHERE i.product_id = $1
              AND ${scopeSql}
              AND i.status <> 'assigned'
              AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.inventory_id = i.id)
              AND NOT EXISTS (SELECT 1 FROM account_replacements a WHERE a.old_inventory_id = i.id OR a.new_inventory_id = i.id)
            ORDER BY i.created_at ${orderDir}
            LIMIT $2`,
          [d.productId, d.amount]
        );
        if (targets.length > 0) {
          const delRes = await db.query(`DELETE FROM inventory WHERE id = ANY($1::uuid[])`, [
            targets.map((t) => t.id),
          ]);
          deleted = delRes.rowCount ?? 0;
          if (deleted > 0) {
            await logStockHistory(db, {
              productId: d.productId,
              adminId: admin.id,
              action: "bulk_deleted",
              delta: -deleted,
              details: `Bulk deleted ${deleted} unused (${d.scope}, ${d.order} first) item(s)`,
            });
          }
        }
        await db.query("COMMIT");
      } catch (e) {
        await db.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        db.release();
      }
      return J({ count: deleted });
    }

    case "POST keys/delete": {
      const r = await pool.query(`DELETE FROM redeem_keys WHERE id = ANY($1) AND redeemed_count = 0`, [
        ids.parse(body).ids,
      ]);
      return J({ count: r.rowCount });
    }

    case "POST stock/bulk-delete-amount": {
      const d = z
        .object({
          productId: uuid,
          amount: z.number().int().min(1).max(50000),
          scope: z.enum(["available", "disabled", "expired", "unused"]).default("available"),
          order: z.enum(["oldest", "newest"]).default("oldest"),
        })
        .parse(body);

      const scopeSql =
        d.scope === "available"
          ? `i.status = 'available' AND (i.expires_at IS NULL OR i.expires_at > now())`
          : d.scope === "disabled"
            ? `i.status = 'disabled'`
            : d.scope === "expired"
              ? `(i.status = 'expired' OR (i.status = 'available' AND i.expires_at <= now()))`
              : `i.status <> 'assigned'`;

      const orderDir = d.order === "newest" ? "DESC" : "ASC";

      const db = await pool.connect();
      let deleted = 0;
      try {
        await db.query("BEGIN");
        const { rows: targets } = await db.query(
          `SELECT i.id
             FROM inventory i
            WHERE i.product_id = $1
              AND ${scopeSql}
              AND i.status <> 'assigned'
              AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.inventory_id = i.id)
              AND NOT EXISTS (SELECT 1 FROM account_replacements a WHERE a.old_inventory_id = i.id OR a.new_inventory_id = i.id)
            ORDER BY i.created_at ${orderDir}
            LIMIT $2`,
          [d.productId, d.amount]
        );
        if (targets.length > 0) {
          const delRes = await db.query(`DELETE FROM inventory WHERE id = ANY($1::uuid[])`, [
            targets.map((t) => t.id),
          ]);
          deleted = delRes.rowCount ?? 0;
          if (deleted > 0) {
            await logStockHistory(db, {
              productId: d.productId,
              adminId: admin.id,
              action: "bulk_deleted",
              delta: -deleted,
              details: `Bulk deleted ${deleted} unused (${d.scope}, ${d.order} first) item(s)`,
            });
          }
        }
        await db.query("COMMIT");
      } catch (e) {
        await db.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        db.release();
      }
      return J({ count: deleted });
    }

    case "GET customers": {
      const q = url.searchParams.get("q")?.trim();
      const pat = q ? `%${q.replace(/[%_\\]/g, "")}%` : null;
      const pg = parsePage(url, "page", 20);
      const [{ rows }, { rows: [cnt] }] = await Promise.all([
        pool.query(
          `SELECT u.id, u.username, u.email, u.status, u.created_at, u.last_login_at,
                  (SELECT count(*)::int FROM orders o WHERE o.user_id = u.id) AS orders,
                  (SELECT count(*)::int FROM account_replacements a WHERE a.user_id = u.id) AS replacements
             FROM users u
            WHERE $1::text IS NULL OR u.username ILIKE $1 OR u.email ILIKE $1
            ORDER BY u.created_at DESC
            LIMIT $2 OFFSET $3`,
          [pat, pg.pageSize, pg.offset]
        ),
        pool.query(`SELECT count(*)::int AS total FROM users u WHERE $1::text IS NULL OR u.username ILIKE $1 OR u.email ILIKE $1`, [pat]),
      ]);
      return J({ rows, total: cnt?.total ?? rows.length, page: pg.page, pageSize: pg.pageSize });
    }

    case "GET customers/detail": {
      const cid = uuid.parse(url.searchParams.get("id"));
      const {
        rows: [customer],
      } = await pool.query(
        `SELECT id, username, email, status, created_at, last_login_at FROM users WHERE id = $1`,
        [cid]
      );
      if (!customer) return J({ error: "Customer not found" }, 404);
      const { rows: orders } = await pool.query(
        `SELECT o.id, o.created_at, o.delivery_status, p.name AS product, i.status AS account_status,
                (SELECT count(*)::int FROM account_replacements a WHERE a.order_id = o.id) AS replacements
           FROM orders o
           JOIN products p ON p.id = o.product_id
           LEFT JOIN inventory i ON i.id = o.inventory_id
          WHERE o.user_id = $1
          ORDER BY o.created_at DESC`,
        [cid]
      );
      const { rows: replacements } = await pool.query(
        `SELECT a.id, a.created_at, a.reason, p.name AS product
           FROM account_replacements a
           JOIN orders o ON o.id = a.order_id
           JOIN products p ON p.id = o.product_id
          WHERE a.user_id = $1
          ORDER BY a.created_at DESC`,
        [cid]
      );
      return J({ customer, orders, replacements });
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
      const pg = parsePage(url, "page", 20);
      const [{ rows }, { rows: [cnt] }] = await Promise.all([
        pool.query(
          `SELECT o.id, o.created_at, o.delivery_status, u.username, p.name AS product,
                  (SELECT k.code FROM redemptions r JOIN redeem_keys k ON k.id = r.key_id WHERE r.order_id = o.id LIMIT 1) AS key_code,
                  (SELECT count(*)::int FROM account_replacements a WHERE a.order_id = o.id) AS replacements
             FROM orders o
             JOIN users u ON u.id = o.user_id
             JOIN products p ON p.id = o.product_id
            ORDER BY o.created_at DESC
            LIMIT $1 OFFSET $2`,
          [pg.pageSize, pg.offset]
        ),
        pool.query(`SELECT count(*)::int AS total FROM orders`),
      ]);
      return J({ rows, total: cnt?.total ?? rows.length, page: pg.page, pageSize: pg.pageSize });
    }

    case "GET replacements": {
      const pg = parsePage(url, "page", 20);
      const [{ rows }, { rows: [cnt] }] = await Promise.all([
        pool.query(
          `SELECT a.id, a.order_id, a.old_inventory_id, a.new_inventory_id, a.reason, a.created_at,
                  u.username, p.name AS product
             FROM account_replacements a
             JOIN users u ON u.id = a.user_id
             JOIN orders o ON o.id = a.order_id
             JOIN products p ON p.id = o.product_id
            ORDER BY a.created_at DESC
            LIMIT $1 OFFSET $2`,
          [pg.pageSize, pg.offset]
        ),
        pool.query(`SELECT count(*)::int AS total FROM account_replacements`),
      ]);
      return J({ rows, total: cnt?.total ?? rows.length, page: pg.page, pageSize: pg.pageSize });
    }

    case "GET support": {
      const statusFilter = url.searchParams.get("status") || null;
      const qRaw = url.searchParams.get("q")?.trim() || null;
      const q = qRaw ? qRaw.replace(/[%_\\]/g, "") : null;
      const [{ rows }, { rows: countRows }] = await Promise.all([
        pool.query(
          `SELECT t.id, t.ticket_code, t.subject, t.category, t.status, t.created_at, t.updated_at,
                  u.username, u.email, p.name AS product_name
             FROM support_tickets t
             JOIN users u ON u.id = t.user_id
             LEFT JOIN products p ON p.id = t.product_id
            WHERE ($1::text IS NULL OR t.status = $1)
              AND (
                $2::text IS NULL
                OR COALESCE(t.ticket_code, '') ILIKE '%' || $2 || '%'
                OR t.subject ILIKE '%' || $2 || '%'
                OR u.username ILIKE '%' || $2 || '%'
                OR u.email ILIKE '%' || $2 || '%'
              )
            ORDER BY t.updated_at DESC
            LIMIT 200`,
          [statusFilter, q]
        ),
        pool.query(
          `SELECT status, count(*)::int AS cnt FROM support_tickets GROUP BY status`
        ),
      ]);
      const counts = {
        open: 0,
        in_progress: 0,
        waiting_customer: 0,
        resolved: 0,
        closed: 0,
      };
      for (const r of countRows) {
        if (r.status in counts) counts[r.status as keyof typeof counts] = r.cnt;
      }
      return J({ rows, counts });
    }

    case "GET support/detail": {
      const id = uuid.parse(url.searchParams.get("id"));
      const {
        rows: [ticket],
      } = await pool.query(
        `SELECT t.*, u.username, u.email, p.name AS product_name
           FROM support_tickets t
           JOIN users u ON u.id = t.user_id
           LEFT JOIN products p ON p.id = t.product_id
          WHERE t.id = $1`,
        [id]
      );
      if (!ticket) return J({ error: "Ticket not found" }, 404);
      const messages = await fetchTicketMessages(pool, id);
      return J({ ticket, messages });
    }

    case "POST support/reply": {
      const d = z
        .object({
          id: uuid,
          body: z.string().trim().max(4000).optional().default(""),
          status: z.enum(SUPPORT_STATUSES).optional(),
          attachments: z.array(attachmentInputSchema).max(MAX_ATTACHMENTS_PER_MSG).optional(),
        })
        .parse(body);

      let files;
      try {
        files = parseAttachmentsInput(d.attachments);
      } catch (e: unknown) {
        return J({ error: (e as Error).message }, 400);
      }
      if (!d.body && files.length === 0) return J({ error: "Reply message or attachment is required" }, 400);

      const {
        rows: [t],
      } = await pool.query(`SELECT id, ticket_code, user_id, subject FROM support_tickets WHERE id = $1`, [d.id]);
      if (!t) return J({ error: "Ticket not found" }, 404);

      const authorLabel = getAdminAuthorLabel(admin);
      const nextStatus = d.status ?? "waiting_customer";

      const db = await pool.connect();
      try {
        await db.query("BEGIN");
        const {
          rows: [msg],
        } = await db.query(
          `INSERT INTO support_messages (ticket_id, sender_type, sender_id, author_name, body)
           VALUES ($1, 'admin', $2, $3, $4)
           RETURNING id`,
          [d.id, admin.id, authorLabel, d.body || "(Attachment)"]
        );
        if (files.length > 0) {
          await saveMessageAttachments(db, msg.id, files);
        }
        await db.query(`UPDATE support_tickets SET status = $2, updated_at = now() WHERE id = $1`, [d.id, nextStatus]);
        await db.query(
          `INSERT INTO notifications (audience, user_id, title, body) VALUES ('customer', $1, $2, $3)`,
          [
            t.user_id,
            `Support replied on #${t.ticket_code}`,
            `${authorLabel}: ${(d.body || "Sent an attachment").slice(0, 120)}`,
          ]
        );
        await db.query("COMMIT");
      } catch (e) {
        await db.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        db.release();
      }
      return J({ ok: true });
    }

    case "POST support/update": {
      const d = z
        .object({
          id: uuid,
          status: z.enum(SUPPORT_STATUSES).optional(),
          category: z.string().trim().min(1).max(60).optional(),
        })
        .parse(body);
      const {
        rows: [prev],
      } = await pool.query(`SELECT id, ticket_code, user_id, subject, status FROM support_tickets WHERE id = $1`, [d.id]);
      if (!prev) return J({ error: "Ticket not found" }, 404);

      await pool.query(
        `UPDATE support_tickets
            SET status = COALESCE($2, status),
                category = COALESCE($3, category),
                updated_at = now()
          WHERE id = $1`,
        [d.id, d.status ?? null, d.category ?? null]
      );

      if (d.status && d.status !== prev.status) {
        const label = SUPPORT_STATUS_LABELS[d.status];
        await pool.query(
          `INSERT INTO notifications (audience, user_id, title, body) VALUES ('customer', $1, $2, $3)`,
          [
            prev.user_id,
            `Ticket #${prev.ticket_code} is now ${label}`,
            d.status === "closed"
              ? `Your ticket "${prev.subject}" was closed by support.`
              : `Status updated to ${label} for "${prev.subject}".`,
          ]
        );
      }
      return J({ ok: true });
    }

    case "GET alerts":
      return J({
        rows: (
          await pool.query(
            `SELECT id, title, body, created_at FROM notifications WHERE audience = 'admin' ORDER BY created_at DESC LIMIT 80`
          )
        ).rows,
      });

    case "POST notifications/broadcast": {
      const d = z
        .object({
          title: z.string().min(2).max(120),
          body: z.string().min(2).max(1000),
          username: z.string().optional(),
        })
        .parse(body);
      if (d.username?.trim()) {
        const {
          rows: [u],
        } = await pool.query(`SELECT id FROM users WHERE username = $1`, [d.username.trim()]);
        if (!u) return J({ error: "Customer not found" }, 404);
        await pool.query(
          `INSERT INTO notifications (audience, user_id, title, body) VALUES ('customer', $1, $2, $3)`,
          [u.id, d.title.trim(), d.body.trim()]
        );
      } else {
        await pool.query(
          `INSERT INTO notifications (audience, user_id, title, body)
           SELECT 'customer', id, $1, $2 FROM users WHERE status = 'active'`,
          [d.title.trim(), d.body.trim()]
        );
      }
      return J({ ok: true });
    }

    case "GET settings": {
      await ensureSiteThemeColumn();
      const { rows } = await pool.query(
        `SELECT site_name, logo_url, description, banner_text, bg_color, secondary_color,
                card_color, accent_color, support_email, terms_text, privacy_text, maintenance_mode, theme
           FROM site_settings WHERE id = 1`
      );
      const settings = rows[0] ? { ...rows[0], theme: normalizeSiteTheme(rows[0].theme) } : null;
      return J({ settings });
    }

    case "POST theme": {
      if (admin.role !== "owner") return J({ error: "Owner role required to switch site theme" }, 403);
      await ensureSiteThemeColumn();
      const d = z.object({ theme: z.enum(["classic", "aura", "onyx", "sellearn", "halftone", "prime"]) }).parse(body);
      await pool.query(`UPDATE site_settings SET theme = $1, updated_at = now() WHERE id = 1`, [d.theme]);
      await invalidateSiteSettingsCache();
      await audit(admin.id, "theme.update", { theme: d.theme }, clientIp(req));
      return J({ ok: true, theme: d.theme });
    }

    case "POST settings": {
      if (admin.role !== "owner") return J({ error: "Owner role required to modify website settings" }, 403);
      await ensureSiteThemeColumn();
      const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
      const d = z
        .object({
          site_name: z.string().min(1).max(80),
          logo_url: z
            .union([z.literal(""), z.string().regex(/^(\/api\/assets\/[0-9a-f-]+|https?:\/\/\S+)$/).max(500)])
            .nullish(),
          description: z.string().max(400),
          banner_text: z.string().max(300).default(""),
          bg_color: hex,
          secondary_color: hex,
          card_color: hex,
          accent_color: hex,
          support_email: z.string().email().max(254),
          terms_text: z.string().max(10000),
          privacy_text: z.string().max(10000),
          maintenance_mode: z.boolean(),
          theme: z.enum(["classic", "aura", "onyx", "sellearn", "halftone", "prime"]).optional(),
        })
        .parse(body);
      const nextTheme = d.theme ? normalizeSiteTheme(d.theme) : undefined;
      await pool.query(
        `UPDATE site_settings
            SET site_name = $1, logo_url = $2, description = $3, banner_text = $4,
                bg_color = $5, secondary_color = $6, card_color = $7, accent_color = $8,
                support_email = $9, terms_text = $10, privacy_text = $11, maintenance_mode = $12,
                theme = COALESCE($13, theme),
                updated_at = now()
          WHERE id = 1`,
        [
          d.site_name,
          d.logo_url || null,
          d.description,
          d.banner_text,
          d.bg_color,
          d.secondary_color,
          d.card_color,
          d.accent_color,
          d.support_email,
          d.terms_text,
          d.privacy_text,
          d.maintenance_mode,
          nextTheme ?? null,
        ]
      );
      await invalidateSiteSettingsCache();
      return J({ ok: true });
    }

    case "GET editor/pages": {
      const settings = await getSiteSettings();
      await ensureSystemPages(settings);
      const { rows } = await pool.query(
        `SELECT page_key, title, slug, is_system, draft_tree, published_tree, updated_at
           FROM site_pages
          ORDER BY is_system DESC, page_key ASC`
      );
      return J({ pages: rows });
    }

    case "POST editor/create": {
      if (admin.role !== "owner") return J({ error: "Owner role required to create pages" }, 403);
      const d = z
        .object({
          title: z.string().min(1).max(80),
          slug: z
            .string()
            .min(2)
            .max(60)
            .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens only"),
        })
        .parse(body);
      const pageKey = `custom-${d.slug}`;
      const starter = getDefaultLegalTree(d.title, "Customize this section in the Visual Website Editor.");
      await pool.query(
        `INSERT INTO site_pages (page_key, title, slug, is_system, draft_tree, published_tree, updated_by)
         VALUES ($1, $2, $3, false, $4::jsonb, $4::jsonb, $5)`,
        [pageKey, d.title.trim(), `/p/${d.slug}`, JSON.stringify(starter), admin.id]
      );
      await invalidateSitePagesCache();
      return J({ pageKey }, 201);
    }

    case "POST editor/save": {
      if (admin.role !== "owner") return J({ error: "Owner role required to save editor drafts" }, 403);
      const d = z
        .object({
          pageKey: z.string().min(1).max(80),
          title: z.string().min(1).max(80).optional(),
          tree: editorTreeSchema,
        })
        .parse(body);
      const res = await pool.query(
        `UPDATE site_pages
            SET draft_tree = $2::jsonb,
                title = COALESCE($3, title),
                updated_by = $4,
                updated_at = now()
          WHERE page_key = $1`,
        [d.pageKey, JSON.stringify(d.tree), d.title?.trim() ?? null, admin.id]
      );
      if (res.rowCount === 0) return J({ error: "Page not found" }, 404);
      return J({ ok: true });
    }

    case "POST editor/publish": {
      if (admin.role !== "owner") return J({ error: "Owner role required to publish pages" }, 403);
      const d = z
        .object({
          pageKey: z.string().min(1).max(80),
          title: z.string().min(1).max(80).optional(),
          tree: editorTreeSchema.optional(),
        })
        .parse(body);
      const res = d.tree
        ? await pool.query(
            `UPDATE site_pages
                SET draft_tree = $2::jsonb,
                    published_tree = $2::jsonb,
                    title = COALESCE($3, title),
                    updated_by = $4,
                    updated_at = now()
              WHERE page_key = $1`,
            [d.pageKey, JSON.stringify(d.tree), d.title?.trim() ?? null, admin.id]
          )
        : await pool.query(
            `UPDATE site_pages
                SET published_tree = draft_tree,
                    updated_by = $2,
                    updated_at = now()
              WHERE page_key = $1`,
            [d.pageKey, admin.id]
          );
      if (res.rowCount === 0) return J({ error: "Page not found" }, 404);
      await invalidateSitePagesCache();
      return J({ ok: true });
    }

    case "POST editor/reset": {
      if (admin.role !== "owner") return J({ error: "Owner role required to reset pages" }, 403);
      const d = z.object({ pageKey: z.string().min(1).max(80) }).parse(body);
      const settings = await getSiteSettings();
      let tree = null;
      if (d.pageKey === "home") tree = getDefaultHomeTree(settings.site_name, settings.description);
      else if (d.pageKey === "dashboard_hero") tree = getDefaultDashboardHeroTree(settings.site_name);
      else if (d.pageKey === "terms") tree = getDefaultLegalTree("Terms & Conditions", settings.terms_text);
      else if (d.pageKey === "privacy") tree = getDefaultLegalTree("Privacy Policy", settings.privacy_text);

      if (tree) {
        await pool.query(
          `UPDATE site_pages SET draft_tree = $2::jsonb, updated_by = $3, updated_at = now() WHERE page_key = $1`,
          [d.pageKey, JSON.stringify(tree), admin.id]
        );
      } else {
        await pool.query(
          `UPDATE site_pages SET draft_tree = published_tree, updated_by = $2, updated_at = now() WHERE page_key = $1`,
          [d.pageKey, admin.id]
        );
      }
      await invalidateSitePagesCache();
      return J({ ok: true });
    }

    case "POST editor/delete": {
      if (admin.role !== "owner") return J({ error: "Owner role required to delete pages" }, 403);
      const d = z.object({ pageKey: z.string().min(1).max(80) }).parse(body);
      const res = await pool.query(`DELETE FROM site_pages WHERE page_key = $1 AND is_system = false`, [d.pageKey]);
      if (res.rowCount === 0) return J({ error: "System pages cannot be deleted" }, 400);
      await invalidateSitePagesCache();
      return J({ ok: true });
    }

    case "GET audit": {
      const { rows } = await pool.query(
        `SELECT l.id, l.action, l.entity_type, l.entity_id, l.meta, l.ip::text AS ip, l.created_at, a.email AS admin_email
           FROM audit_logs l
           LEFT JOIN admin_users a ON a.id = l.admin_id
          ORDER BY l.created_at DESC
          LIMIT 10`
      );
      return J({ rows });
    }

    case "GET backup": {
      if (admin.role !== "owner") return J({ error: "Owner role required for backups" }, 403);
      const tables = [
        "site_settings",
        "products",
        "inventory",
        "redeem_keys",
        "users",
        "orders",
        "redemptions",
        "account_replacements",
        "entitlement_transfers",
        "support_tickets",
        "support_messages",
        "notifications",
      ];
      const dump: Record<string, unknown[]> = {};
      for (const t of tables) {
        const { rows } = await pool.query(`SELECT * FROM ${t}`);
        dump[t] = rows.map((row) =>
          Object.fromEntries(
            Object.entries(row).map(([k, v]) => [k, Buffer.isBuffer(v) ? v.toString("base64") : v])
          )
        );
      }
      await audit(admin.id, "backup/export", { tables: tables.length }, clientIp(req));
      await sendAdminDiscordAlert({
        title: "Database Backup Exported",
        description: "Administrator downloaded a full JSON backup from `/api/admin/backup`.",
        severity: "warn",
        fields: [
          { name: "Admin", value: admin.email, inline: true },
          { name: "IP", value: clientIp(req) ?? "local", inline: true },
        ],
      });
      return new NextResponse(JSON.stringify({ createdAt: new Date().toISOString(), tables: dump }, null, 2), {
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename="kg-redeem-backup-${new Date().toISOString().slice(0, 10)}.json"`,
        },
      });
    }

    case "GET security": {
      if (admin.role !== "owner") return J({ error: "Owner role required" }, 403);
      const { rows } = await pool.query(
        `SELECT email, totp_enabled, totp_recovery_hashes FROM admin_users WHERE id = $1`,
        [admin.id]
      );
      const row = rows[0] as { email: string; totp_enabled: boolean; totp_recovery_hashes: string[] | null } | undefined;
      const wh = await getAdminDiscordWebhookUrl();
      return J({
        email: row?.email ?? admin.email,
        allowedEmail: ALLOWED_ADMIN_EMAIL,
        totpEnabled: Boolean(row?.totp_enabled),
        backupCodesRemaining: Array.isArray(row?.totp_recovery_hashes) ? row.totp_recovery_hashes.length : 0,
        webhookConfigured: Boolean(wh.url),
        webhookSource: wh.source,
        webhookMasked: wh.url ? maskWebhookUrl(wh.url) : null,
      });
    }

    case "POST security/password": {
      if (admin.role !== "owner") return J({ error: "Owner role required" }, 403);
      const d = z
        .object({
          currentPassword: z.string().min(1).max(128),
          newPassword: z.string().min(12, "New admin password must be at least 12 characters").max(128),
        })
        .parse(body);

      if (d.newPassword === "789789789") {
        return J({ error: "Please choose a stronger password than the default." }, 400);
      }

      const { rows } = await pool.query(`SELECT password_hash FROM admin_users WHERE id = $1`, [admin.id]);
      const ok = rows[0]?.password_hash
        ? await argon2.verify(rows[0].password_hash, d.currentPassword).catch(() => false)
        : false;
      if (!ok) return J({ error: "Current password is incorrect." }, 403);

      const newHash = await argon2.hash(d.newPassword, { type: argon2.argon2id });
      await pool.query(`UPDATE admin_users SET password_hash = $2 WHERE id = $1`, [admin.id, newHash]);

      const currentToken = (await cookies()).get("asid")?.value;
      if (currentToken) {
        await pool.query(`DELETE FROM admin_sessions WHERE admin_id = $1 AND token_hash <> $2`, [
          admin.id,
          sha256(currentToken),
        ]);
      } else {
        await pool.query(`DELETE FROM admin_sessions WHERE admin_id = $1`, [admin.id]);
      }

      await sendAdminDiscordAlert({
        title: "Admin Password Changed",
        description: "The administrator password was updated and all other admin sessions were signed out.",
        severity: "warn",
        fields: [
          { name: "Admin", value: admin.email, inline: true },
          { name: "IP", value: clientIp(req) ?? "local", inline: true },
        ],
      });
      return J({ ok: true });
    }

    case "POST security/2fa/setup": {
      if (admin.role !== "owner") return J({ error: "Owner role required" }, 403);
      const secret = generateTotpSecret();
      await pool.query(`UPDATE admin_users SET totp_pending_enc = $2 WHERE id = $1`, [admin.id, encrypt(secret)]);
      const otpauthUrl = buildOtpAuthUrl(secret, admin.email);
      const qrDataUrl = await generateTotpQrDataUrl(otpauthUrl);
      return J({ qrDataUrl, manualKey: secret });
    }

    case "POST security/2fa/enable": {
      if (admin.role !== "owner") return J({ error: "Owner role required" }, 403);
      const d = z
        .object({
          password: z.string().min(1).max(128),
          code: z.string().min(6).max(12),
        })
        .parse(body);

      const { rows } = await pool.query(`SELECT password_hash, totp_pending_enc FROM admin_users WHERE id = $1`, [
        admin.id,
      ]);
      const row = rows[0] as { password_hash: string; totp_pending_enc: Buffer | null } | undefined;
      if (!row?.totp_pending_enc) {
        return J({ error: "Generate a 2FA QR code first." }, 400);
      }
      if (!(await argon2.verify(row.password_hash, d.password).catch(() => false))) {
        return J({ error: "Password is incorrect." }, 403);
      }

      const pendingSecret = decrypt(row.totp_pending_enc);
      const verified = verifyTotpCode(pendingSecret, d.code, Date.now(), 1);
      if (!verified.valid) {
        return J({ error: "Invalid 6-digit authenticator code. Check your device clock and try again." }, 400);
      }

      const backupCodes = generateBackupCodes(8);
      const backupHashes = backupCodes.map((c) => hmac(`backup:${normalizeCode(c)}`).toString("hex"));

      await pool.query(
        `UPDATE admin_users
            SET totp_secret_enc = totp_pending_enc,
                totp_pending_enc = NULL,
                totp_enabled = true,
                totp_recovery_hashes = $2::jsonb,
                totp_last_step = $3
          WHERE id = $1`,
        [admin.id, JSON.stringify(backupHashes), verified.matchedStep ?? null]
      );

      await sendAdminDiscordAlert({
        title: "Admin 2FA Enabled",
        description: "Authenticator app 2FA is now protecting the Admin Panel.",
        severity: "info",
        fields: [
          { name: "Admin", value: admin.email, inline: true },
          { name: "IP", value: clientIp(req) ?? "local", inline: true },
        ],
      });
      return J({ ok: true, backupCodes });
    }

    case "POST security/2fa/disable": {
      if (admin.role !== "owner") return J({ error: "Owner role required" }, 403);
      const d = z
        .object({
          password: z.string().min(1).max(128),
          code: z.string().min(6).max(24),
        })
        .parse(body);

      const { rows } = await pool.query(
        `SELECT password_hash, totp_enabled, totp_secret_enc, totp_recovery_hashes, totp_last_step
           FROM admin_users WHERE id = $1`,
        [admin.id]
      );
      const row = rows[0] as
        | {
            password_hash: string;
            totp_enabled: boolean;
            totp_secret_enc: Buffer | null;
            totp_recovery_hashes: string[] | null;
            totp_last_step: string | number | null;
          }
        | undefined;
      if (!row?.totp_enabled || !row.totp_secret_enc) {
        return J({ error: "2FA is not enabled." }, 400);
      }
      if (!(await argon2.verify(row.password_hash, d.password).catch(() => false))) {
        return J({ error: "Password is incorrect." }, 403);
      }

      const secret = decrypt(row.totp_secret_enc);
      const totpCheck = verifyTotpCode(
        secret,
        d.code,
        Date.now(),
        1,
        row.totp_last_step !== null ? Number(row.totp_last_step) : null
      );
      let backupOk = false;
      if (!totpCheck.valid) {
        const clean = normalizeCode(d.code);
        const hashes = Array.isArray(row.totp_recovery_hashes) ? row.totp_recovery_hashes : [];
        if (clean.length === 8) {
          const cand = hmac(`backup:${clean}`).toString("hex");
          backupOk = hashes.some((h) => {
            const a = Buffer.from(h);
            const b = Buffer.from(cand);
            return a.length === b.length && timingSafeEqual(a, b);
          });
        }
      }
      if (!totpCheck.valid && !backupOk) {
        return J({ error: "Invalid 2FA or backup code." }, 403);
      }

      await pool.query(
        `UPDATE admin_users
            SET totp_enabled = false,
                totp_secret_enc = NULL,
                totp_pending_enc = NULL,
                totp_recovery_hashes = '[]'::jsonb,
                totp_last_step = NULL
          WHERE id = $1`,
        [admin.id]
      );

      await sendAdminDiscordAlert({
        title: "Admin 2FA Disabled",
        description: "Two-factor authentication was turned off on the Admin Panel.",
        severity: "danger",
        fields: [
          { name: "Admin", value: admin.email, inline: true },
          { name: "IP", value: clientIp(req) ?? "local", inline: true },
        ],
      });
      return J({ ok: true });
    }

    case "POST security/webhook": {
      if (admin.role !== "owner") return J({ error: "Owner role required" }, 403);
      const d = z.object({ webhookUrl: z.string().max(500) }).parse(body);
      const raw = d.webhookUrl.trim();
      if (raw && !isValidDiscordWebhookUrl(raw)) {
        return J({ error: "Enter a valid Discord webhook URL (https://discord.com/api/webhooks/...)." }, 400);
      }
      await pool.query(`UPDATE site_settings SET admin_discord_webhook_enc = $1 WHERE id = 1`, [
        raw ? encrypt(raw) : null,
      ]);
      if (raw) {
        await sendAdminDiscordAlert({
          title: "Discord Security Alerts Connected",
          description: "Your KG Keys Admin Panel will now post login and critical action alerts here.",
          severity: "info",
          fields: [
            { name: "Configured By", value: admin.email, inline: true },
            { name: "IP", value: clientIp(req) ?? "local", inline: true },
          ],
        });
      }
      return J({ ok: true });
    }

    case "POST security/webhook/test": {
      if (admin.role !== "owner") return J({ error: "Owner role required" }, 403);
      const sent = await sendAdminDiscordAlert({
        title: "Test Security Alert",
        description: "Discord security webhook test succeeded from KG Keys Admin Panel.",
        severity: "info",
        fields: [
          { name: "Triggered By", value: admin.email, inline: true },
          { name: "IP", value: clientIp(req) ?? "local", inline: true },
        ],
      });
      if (!sent) {
        return J({ error: "Failed to send alert. Verify your Discord webhook URL is saved and valid." }, 400);
      }
      return J({ ok: true });
    }

    case "GET discord-poster": {
      await ensureDiscordPosterSchema();
      const [{ rows: presets }, { rows: posts }] = await Promise.all([
        pool.query(`SELECT id, label, webhook_masked, created_at FROM discord_webhook_presets ORDER BY created_at DESC`),
        pool.query(
          `SELECT id, channel_label, title, color, sender_name, description, thumbnail_url, banner_url, buttons, created_at
             FROM discord_post_logs
            ORDER BY created_at DESC
            LIMIT 20`
        ),
      ]);
      return J({ presets, posts });
    }

    case "POST discord-poster/presets": {
      await ensureDiscordPosterSchema();
      const d = z
        .object({
          label: z.string().min(1).max(60),
          webhookUrl: z.string().min(10).max(500),
        })
        .parse(body);
      const rawUrl = d.webhookUrl.trim();
      if (!isValidDiscordWebhookUrl(rawUrl)) {
        return J({ error: "Enter a valid Discord webhook URL (https://discord.com/api/webhooks/...)." }, 400);
      }
      const {
        rows: [preset],
      } = await pool.query(
        `INSERT INTO discord_webhook_presets (label, webhook_enc, webhook_masked)
         VALUES ($1, $2, $3)
         RETURNING id, label, webhook_masked, created_at`,
        [d.label.trim(), encrypt(rawUrl), maskWebhookUrl(rawUrl)]
      );
      return J({ preset }, 201);
    }

    case "POST discord-poster/presets/delete": {
      await ensureDiscordPosterSchema();
      const { id } = z.object({ id: uuid }).parse(body);
      await pool.query(`DELETE FROM discord_webhook_presets WHERE id = $1`, [id]);
      return J({ ok: true });
    }

    case "POST discord-poster/send": {
      await ensureDiscordPosterSchema();
      const d = z
        .object({
          sendMode: z.enum(["webhook", "bot"]).default("webhook"),
          presetId: uuid.nullish(),
          webhookUrl: z.string().max(500).nullish(),
          botChannelId: z.string().max(40).nullish(),
          interactiveTicketPanelId: uuid.nullish(),
          channelLabel: z.string().max(80).nullish(),
          senderName: z.string().min(1).max(80),
          title: z.string().min(1).max(256),
          color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#e50914"),
          description: z.string().min(1).max(4000),
          thumbnailUrl: z.string().max(1000).nullish(),
          bannerUrl: z.string().max(1000).nullish(),
          buttons: z
            .array(
              z.object({
                emoji: z.string().max(64).optional(),
                label: z.string().max(80),
                url: z.string().max(500),
              })
            )
            .max(5)
            .default([]),
        })
        .parse(body);

      const origin = getRequestOrigin(req);
      let payload;
      try {
        payload = buildDiscordPosterPayload(
          {
            senderName: d.senderName,
            title: d.title,
            color: d.color,
            description: d.description,
            thumbnailUrl: d.thumbnailUrl,
            bannerUrl: d.bannerUrl,
            buttons: d.buttons,
          },
          origin
        );
      } catch (err) {
        return J({ error: (err as Error).message }, 400);
      }

      if (d.interactiveTicketPanelId) {
        const existingBtns = (payload.components?.[0]?.components ?? []) as unknown[];
        const ticketBtn = {
          type: 2,
          style: 1,
          custom_id: `kg_tkt:open:${d.interactiveTicketPanelId}:${encodeURIComponent(d.title.trim().slice(0, 40))}`,
          label: "Open a ticket",
          emoji: { name: "🎫" },
        };
        payload.components = [
          {
            type: 1,
            components: [ticketBtn, ...existingBtns].slice(0, 5) as never[],
          },
        ];
      }

      let resolvedLabel = d.channelLabel?.trim() || "";
      let messageId: string | null = null;

      if (d.sendMode === "bot") {
        const chId = d.botChannelId?.trim();
        if (!chId) return J({ error: "Select a Discord channel to post via Ticket Bot." }, 400);
        const cfg = await getDiscordTicketConfig();
        if (!cfg.resolvedBotToken) {
          return J({ error: "Bot Token is not configured yet in Discord Tickets → Bot Setup." }, 400);
        }
        try {
          const botPayload = {
            embeds: payload.embeds,
            ...(payload.components ? { components: payload.components } : {}),
          };
          const sentBot = await discordRest<{ id?: string }>(cfg.resolvedBotToken, `/channels/${chId}/messages`, {
            method: "POST",
            body: botPayload,
          });
          messageId = sentBot.id ?? null;
          if (!resolvedLabel) resolvedLabel = `Bot · #${chId.slice(-6)}`;
        } catch (err) {
          return J({ error: `Discord Bot post failed: ${(err as Error).message}` }, 400);
        }
      } else {
        let targetWebhook = (d.webhookUrl ?? "").trim();

        if (d.presetId) {
          const { rows } = await pool.query(
            `SELECT label, webhook_enc FROM discord_webhook_presets WHERE id = $1 LIMIT 1`,
            [d.presetId]
          );
          if (!rows[0]) return J({ error: "Saved webhook preset not found." }, 404);
          targetWebhook = decrypt(rows[0].webhook_enc).trim();
          if (!resolvedLabel) resolvedLabel = rows[0].label;
        }

        if (!targetWebhook || !isValidDiscordWebhookUrl(targetWebhook)) {
          return J({ error: "Select a saved webhook or enter a valid Discord webhook URL." }, 400);
        }

        try {
          if (d.interactiveTicketPanelId) {
            const cfg = await getDiscordTicketConfig();
            const res = await sendInteractiveViaWebhookUrl({
              webhookUrl: targetWebhook,
              senderName: d.senderName,
              origin,
              payload: {
                embeds: payload.embeds,
                ...(payload.components ? { components: payload.components } : {}),
              },
              hasInteractiveButtons: true,
              botToken: cfg.resolvedBotToken,
              applicationId: cfg.application_id,
            });
            messageId = res.messageId;
          } else {
            const sent = await postDiscordPosterWebhook(targetWebhook, payload);
            messageId = sent.messageId;
          }
        } catch (err) {
          return J({ error: `Discord rejected post: ${(err as Error).message}` }, 400);
        }
        if (!resolvedLabel) resolvedLabel = maskWebhookUrl(targetWebhook);
      }

      await pool.query(
        `INSERT INTO discord_post_logs
           (channel_label, title, color, sender_name, description, thumbnail_url, banner_url, buttons)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [
          resolvedLabel,
          d.title.trim(),
          d.color,
          d.senderName.trim(),
          d.description,
          d.thumbnailUrl?.trim() || null,
          d.bannerUrl?.trim() || null,
          JSON.stringify(d.buttons.filter((b) => b.label.trim() && b.url.trim())),
        ]
      );

      return J({ ok: true, messageId });
    }

    case "POST discord-poster/posts/delete": {
      await ensureDiscordPosterSchema();
      const { id } = z.object({ id: uuid }).parse(body);
      await pool.query(`DELETE FROM discord_post_logs WHERE id = $1`, [id]);
      return J({ ok: true });
    }

    case "GET discord/purge": {
      await ensureDiscordPurgeSchema();
      const [cfg, cronSecret, { rows: rules }] = await Promise.all([
        getDiscordTicketConfig(),
        getOrCreatePurgeCronSecret(),
        pool.query<DiscordPurgeRule>(`SELECT * FROM discord_purge_rules ORDER BY created_at DESC`),
      ]);

      let guildChannels: Array<{ id: string; name: string; type: number }> = [];
      if (cfg.resolvedBotToken && cfg.guild_id) {
        try {
          const all = await discordRest<Array<{ id: string; name: string; type: number; position?: number }>>(
            cfg.resolvedBotToken,
            `/guilds/${cfg.guild_id}/channels`
          );
          guildChannels = all
            .filter((c) => c.type === 0 || c.type === 5)
            .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
            .map((c) => ({ id: c.id, name: c.name, type: c.type }));
        } catch {
          guildChannels = [];
        }
      }

      return J({
        rules,
        cronSecret,
        baseOrigin: getRequestOrigin(req),
        botConnected: Boolean(cfg.resolvedBotToken && cfg.guild_id),
        guildChannels,
      });
    }

    case "POST discord/purge/save": {
      await ensureDiscordPurgeSchema();
      const d = z
        .object({
          id: uuid.optional(),
          channel_id: z.string().regex(/^\d{15,24}$/, "Enter a valid Discord Channel ID"),
          channel_name: z.string().max(100).default(""),
          mode: z.enum(["clone", "bulk"]).default("clone"),
          interval_minutes: z.coerce.number().int().min(5).max(10080).default(60),
          title: z.string().min(1).max(200).default("Automatic Purge"),
          description: z
            .string()
            .max(1500)
            .default("Kami Games Keys cleans chatting channels every hour to maintain a clean environment."),
          accent_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#E50914"),
          thumbnail_url: z.string().max(600).nullish(),
          enabled: z.boolean().default(true),
        })
        .parse(body);

      const cleanChannelName = d.channel_name.trim()
        ? d.channel_name.trim().startsWith("#")
          ? d.channel_name.trim()
          : `#${d.channel_name.trim()}`
        : "";
      const thumb = d.thumbnail_url?.trim() || null;

      if (d.id) {
        await pool.query(
          `UPDATE discord_purge_rules
              SET channel_id = $2,
                  channel_name = $3,
                  mode = $4,
                  interval_minutes = $5,
                  title = $6,
                  description = $7,
                  accent_color = $8,
                  thumbnail_url = $9,
                  enabled = $10,
                  next_purge_at = COALESCE(next_purge_at, now() + make_interval(mins => $5)),
                  updated_at = now()
            WHERE id = $1`,
          [
            d.id,
            d.channel_id,
            cleanChannelName,
            d.mode,
            d.interval_minutes,
            d.title.trim(),
            d.description.trim(),
            d.accent_color,
            thumb,
            d.enabled,
          ]
        );
        return J({ ok: true, id: d.id });
      }

      const {
        rows: [inserted],
      } = await pool.query<{ id: string }>(
        `INSERT INTO discord_purge_rules (
           channel_id, channel_name, mode, interval_minutes, title, description,
           accent_color, thumbnail_url, enabled, next_purge_at
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now() + make_interval(mins => $4))
         RETURNING id`,
        [
          d.channel_id,
          cleanChannelName,
          d.mode,
          d.interval_minutes,
          d.title.trim(),
          d.description.trim(),
          d.accent_color,
          thumb,
          d.enabled,
        ]
      );
      return J({ ok: true, id: inserted.id }, 201);
    }

    case "POST discord/purge/toggle": {
      await ensureDiscordPurgeSchema();
      const d = z.object({ id: uuid, enabled: z.boolean() }).parse(body);
      await pool.query(
        `UPDATE discord_purge_rules
            SET enabled = $2,
                next_purge_at = CASE WHEN $2 THEN now() + make_interval(mins => interval_minutes) ELSE next_purge_at END,
                updated_at = now()
          WHERE id = $1`,
        [d.id, d.enabled]
      );
      return J({ ok: true });
    }

    case "POST discord/purge/run": {
      await ensureDiscordPurgeSchema();
      const d = z.object({ id: uuid }).parse(body);
      const { rows } = await pool.query<DiscordPurgeRule>(
        `SELECT * FROM discord_purge_rules WHERE id = $1 LIMIT 1`,
        [d.id]
      );
      if (!rows[0]) return J({ error: "Purge rule not found" }, 404);
      const res = await executeChannelPurge(rows[0], { baseOrigin: getRequestOrigin(req) });
      if (!res.ok) return J({ error: res.error || "Purge failed", result: res }, 400);
      return J({ ok: true, result: res });
    }

    case "POST discord/purge/delete": {
      await ensureDiscordPurgeSchema();
      const d = z.object({ id: uuid }).parse(body);
      await pool.query(`DELETE FROM discord_purge_rules WHERE id = $1`, [d.id]);
      return J({ ok: true });
    }

    case "POST discord/purge/rotate-secret": {
      const cronSecret = await rotatePurgeCronSecret();
      return J({ ok: true, cronSecret });
    }

    case "GET discord-tickets": {
      await ensureDiscordPosterSchema();
      const cfg = await getDiscordTicketConfig();
      const [{ rows: panels }, { rows: tickets }, { rows: webhookPresets }] = await Promise.all([
        pool.query(`SELECT * FROM discord_ticket_panels ORDER BY created_at ASC`),
        pool.query(
          `SELECT id, ticket_number, panel_id, panel_type, guild_id, channel_id, creator_discord_id,
                  creator_username, topic, field1_value, field2_value, claimed_by_id, claimed_by_name,
                  status, closed_by_id, closed_by_name, message_count,
                  (transcript_html IS NOT NULL) AS has_transcript,
                  created_at, closed_at
             FROM discord_tickets
            ORDER BY ticket_number DESC
            LIMIT 100`
        ),
        pool.query(`SELECT id, label, webhook_masked, created_at FROM discord_webhook_presets ORDER BY created_at DESC`),
      ]);
      return J({
        config: {
          application_id: cfg.application_id,
          guild_id: cfg.guild_id,
          public_key: cfg.public_key,
          has_bot_token: Boolean(cfg.resolvedBotToken),
          bot_token_masked: cfg.bot_token_masked || (cfg.resolvedBotToken ? "Configured via ENV" : null),
          support_category_id: cfg.support_category_id,
          purchase_category_id: cfg.purchase_category_id,
          log_channel_id: cfg.log_channel_id,
          notify_channel_id: cfg.notify_channel_id,
          staff_role_ids: cfg.staff_role_ids,
          max_open_per_user: cfg.max_open_per_user,
          channel_name_format: cfg.channel_name_format,
          auto_dm_transcript: cfg.auto_dm_transcript,
          next_ticket_number: cfg.next_ticket_number,
        },
        panels,
        tickets,
        webhookPresets,
      });
    }

    case "GET discord-tickets/transcript": {
      await ensureDiscordTicketsSchema();
      const url = new URL(req.url);
      const id = uuid.parse(url.searchParams.get("id"));
      const { rows } = await pool.query(
        `SELECT ticket_number, panel_type, transcript_html FROM discord_tickets WHERE id = $1 LIMIT 1`,
        [id]
      );
      if (!rows[0]?.transcript_html) return J({ error: "Transcript not found." }, 404);
      const numStr = String(rows[0].ticket_number).padStart(4, "0");
      return J({
        html: rows[0].transcript_html,
        filename: `transcript-${rows[0].panel_type === "purchase" ? "buy" : "ticket"}-${numStr}.html`,
      });
    }

    case "POST discord-tickets/config": {
      if (admin.role !== "owner") return J({ error: "Owner role required" }, 403);
      const d = z
        .object({
          application_id: z.string().min(5).max(40),
          guild_id: z.string().min(5).max(40),
          public_key: z
            .string()
            .trim()
            .refine((v) => v === "" || /^[0-9a-fA-F]{64}$/.test(v), {
              message: "Public Key must be the 64-character hex string from Discord Developer Portal → General Information.",
            })
            .optional(),
          bot_token: z.string().max(300).optional(),
          support_category_id: z.string().max(40).nullish(),
          purchase_category_id: z.string().max(40).nullish(),
          log_channel_id: z.string().max(40).nullish(),
          notify_channel_id: z.string().max(40).nullish(),
          staff_role_ids: z.array(z.string().max(40)).max(20).optional(),
          max_open_per_user: z.number().int().min(0).max(10).optional(),
          channel_name_format: z.string().min(3).max(60).optional(),
          auto_dm_transcript: z.boolean().optional(),
        })
        .parse(body);

      await saveBotCredentials({
        applicationId: d.application_id,
        guildId: d.guild_id,
        publicKey: d.public_key,
        botToken: d.bot_token,
        supportCategoryId: d.support_category_id ?? null,
        purchaseCategoryId: d.purchase_category_id ?? null,
        logChannelId: d.log_channel_id ?? null,
        notifyChannelId: d.notify_channel_id ?? null,
        staffRoleIds: d.staff_role_ids,
        maxOpenPerUser: d.max_open_per_user,
        channelNameFormat: d.channel_name_format,
        autoDmTranscript: d.auto_dm_transcript,
      });
      return J({ ok: true });
    }

    case "POST discord-tickets/guild-info": {
      const cfg = await getDiscordTicketConfig();
      const guildId = z.string().max(40).optional().parse((body as { guildId?: string }).guildId) || cfg.guild_id;
      if (!cfg.resolvedBotToken) {
        return J({ error: "Save your Discord Bot Token first to fetch server channels & roles." }, 400);
      }
      if (!guildId) {
        return J({ error: "Enter your Discord Server (Guild) ID first." }, 400);
      }
      try {
        const [guild, channels, roles] = await Promise.all([
          discordRest<{ id: string; name: string }>(cfg.resolvedBotToken, `/guilds/${guildId}`),
          discordRest<Array<{ id: string; name: string; type: number; parent_id?: string | null; position?: number }>>(
            cfg.resolvedBotToken,
            `/guilds/${guildId}/channels`
          ),
          discordRest<Array<{ id: string; name: string; color: number; position: number; managed: boolean }>>(
            cfg.resolvedBotToken,
            `/guilds/${guildId}/roles`
          ),
        ]);
        const categories = channels
          .filter((c) => c.type === 4)
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
        const textChannels = channels
          .filter((c) => c.type === 0 || c.type === 5)
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
        const cleanRoles = roles
          .filter((r) => r.name !== "@everyone")
          .sort((a, b) => b.position - a.position);

        return J({ guild, categories, textChannels, roles: cleanRoles });
      } catch (err) {
        return J({ error: `Discord API failed: ${(err as Error).message}. Check Bot Token & make sure the Bot is invited to Guild ${guildId}.` }, 400);
      }
    }

    case "POST discord-tickets/panels/save": {
      await ensureDiscordTicketsSchema();
      const d = z
        .object({
          id: uuid.nullish(),
          name: z.string().min(1).max(80),
          panel_type: z.enum(["support", "purchase"]).default("support"),
          target_channel_id: z.string().max(40).nullish(),
          sender_name: z.string().min(1).max(80).default("Kami Games Keys"),
          accent_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#6c5ce7"),
          title: z.string().max(256).default(""),
          banner_url: z.string().max(1000).nullish(),
          sections: z
            .array(z.object({ text: z.string().max(4000), dividerAfter: z.boolean().default(false) }))
            .max(10)
            .default([]),
          button_label: z.string().min(1).max(80).default("Support"),
          button_emoji: z.string().max(64).default("🎟️"),
          button_style: z.number().int().min(1).max(4).default(1),
          extra_buttons: z
            .array(
              z.object({
                panel_id: uuid,
                label: z.string().min(1).max(80),
                emoji: z.string().max(64).optional(),
                style: z.number().int().min(1).max(4).default(3),
              })
            )
            .max(3)
            .default([]),
          link_buttons: z
            .array(z.object({ emoji: z.string().max(64).optional(), label: z.string().max(80), url: z.string().max(500) }))
            .max(4)
            .default([]),
          modal_title: z.string().min(1).max(45).default("Open a ticket"),
          field1_label: z.string().max(45).default(""),
          field1_placeholder: z.string().max(100).nullish(),
          field1_required: z.boolean().default(false),
          field2_label: z.string().max(45).default(""),
          field2_placeholder: z.string().max(100).nullish(),
          field2_required: z.boolean().default(false),
          topics: z
            .array(
              z.object({
                value: z.string().min(1).max(100),
                label: z.string().min(1).max(100),
                description: z.string().max(100).optional(),
                emoji: z.string().max(64).optional(),
              })
            )
            .max(25)
            .default([]),
          welcome_title: z.string().min(1).max(256).default("Ticket Opened"),
          welcome_description: z.string().min(1).max(4000).default("Staff will be with you shortly."),
          category_id: z.string().max(40).nullish(),
        })
        .parse(body);

      if (d.id) {
        const { rows } = await pool.query(
          `UPDATE discord_ticket_panels
              SET name=$2, panel_type=$3, target_channel_id=$4, sender_name=$5, accent_color=$6, title=$7, banner_url=$8,
                  sections=$9::jsonb, button_label=$10, button_emoji=$11, button_style=$12, extra_buttons=$13::jsonb,
                  link_buttons=$14::jsonb, modal_title=$15, field1_label=$16, field1_placeholder=$17, field1_required=$18,
                  field2_label=$19, field2_placeholder=$20, field2_required=$21, topics=$22::jsonb,
                  welcome_title=$23, welcome_description=$24, category_id=$25
            WHERE id=$1
        RETURNING *`,
          [
            d.id,
            d.name.trim(),
            d.panel_type,
            d.target_channel_id?.trim() || null,
            d.sender_name.trim(),
            d.accent_color,
            d.title.trim(),
            d.banner_url?.trim() || null,
            JSON.stringify(d.sections),
            d.button_label.trim(),
            d.button_emoji.trim(),
            d.button_style,
            JSON.stringify(d.extra_buttons),
            JSON.stringify(d.link_buttons),
            d.modal_title.trim(),
            d.field1_label.trim(),
            d.field1_placeholder?.trim() || null,
            d.field1_required,
            d.field2_label.trim(),
            d.field2_placeholder?.trim() || null,
            d.field2_required,
            JSON.stringify(d.topics),
            d.welcome_title.trim(),
            d.welcome_description.trim(),
            d.category_id?.trim() || null,
          ]
        );
        invalidateDiscordBotCache(d.id);
        return J({ panel: rows[0] });
      }

      const { rows } = await pool.query(
        `INSERT INTO discord_ticket_panels (
          name, panel_type, target_channel_id, sender_name, accent_color, title, banner_url,
          sections, button_label, button_emoji, button_style, extra_buttons, link_buttons,
          modal_title, field1_label, field1_placeholder, field1_required,
          field2_label, field2_placeholder, field2_required, topics,
          welcome_title, welcome_description, category_id
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12::jsonb,$13::jsonb,$14,$15,$16,$17,$18,$19,$20,$21::jsonb,$22,$23,$24)
        RETURNING *`,
        [
          d.name.trim(),
          d.panel_type,
          d.target_channel_id?.trim() || null,
          d.sender_name.trim(),
          d.accent_color,
          d.title.trim(),
          d.banner_url?.trim() || null,
          JSON.stringify(d.sections),
          d.button_label.trim(),
          d.button_emoji.trim(),
          d.button_style,
          JSON.stringify(d.extra_buttons),
          JSON.stringify(d.link_buttons),
          d.modal_title.trim(),
          d.field1_label.trim(),
          d.field1_placeholder?.trim() || null,
          d.field1_required,
          d.field2_label.trim(),
          d.field2_placeholder?.trim() || null,
          d.field2_required,
          JSON.stringify(d.topics),
          d.welcome_title.trim(),
          d.welcome_description.trim(),
          d.category_id?.trim() || null,
        ]
      );
      return J({ panel: rows[0] }, 201);
    }

    case "POST discord-tickets/panels/delete": {
      await ensureDiscordTicketsSchema();
      const { id } = z.object({ id: uuid }).parse(body);
      await pool.query(`DELETE FROM discord_ticket_panels WHERE id = $1`, [id]);
      return J({ ok: true });
    }

    case "POST discord-tickets/panels/send": {
      const cfg = await getDiscordTicketConfig();
      const d = z
        .object({
          panelId: uuid,
          presetId: uuid.nullish(),
          webhookUrl: z.string().max(500).nullish(),
          channelId: z.string().max(40).nullish(),
        })
        .parse(body);

      const { rows } = await pool.query(`SELECT * FROM discord_ticket_panels WHERE id = $1 LIMIT 1`, [d.panelId]);
      const panel = rows[0] as DiscordTicketPanel | undefined;
      if (!panel) return J({ error: "Ticket panel not found." }, 404);

      const origin = getRequestOrigin(req);
      let payload;
      try {
        payload = buildTicketPanelPayload(panel, origin);
      } catch (err) {
        return J({ error: (err as Error).message }, 400);
      }

      let targetWebhook = (d.webhookUrl ?? "").trim();
      if (d.presetId) {
        const { rows: pr } = await pool.query(
          `SELECT webhook_enc FROM discord_webhook_presets WHERE id = $1 LIMIT 1`,
          [d.presetId]
        );
        if (!pr[0]) return J({ error: "Saved webhook preset not found." }, 404);
        targetWebhook = decrypt(pr[0].webhook_enc).trim();
      }

      if (targetWebhook) {
        if (!isValidDiscordWebhookUrl(targetWebhook)) {
          return J({ error: "Enter a valid Discord Webhook URL (https://discord.com/api/webhooks/...)." }, 400);
        }
        try {
          const sent = await sendInteractiveViaWebhookUrl({
            webhookUrl: targetWebhook,
            senderName: panel.sender_name || "Kami Games Keys",
            origin,
            payload,
            hasInteractiveButtons: true,
            botToken: cfg.resolvedBotToken,
            applicationId: cfg.application_id,
          });
          await pool.query(
            `UPDATE discord_ticket_panels SET target_channel_id = COALESCE($2, target_channel_id), target_webhook_masked = $3, sent_message_id = $4 WHERE id = $1`,
            [panel.id, sent.channelId, maskWebhookUrl(targetWebhook), sent.messageId]
          );
          return J({ ok: true, messageId: sent.messageId, channelId: sent.channelId });
        } catch (err) {
          return J({ error: (err as Error).message }, 400);
        }
      }

      const chId = d.channelId?.trim();
      if (!chId) {
        return J({ error: "Select a saved Webhook preset or paste a Discord Webhook URL." }, 400);
      }
      if (!cfg.resolvedBotToken) {
        return J({ error: "Save your Discord Bot Token in Bot Setup first." }, 400);
      }
      try {
        const sent = await discordRest<{ id: string }>(cfg.resolvedBotToken, `/channels/${chId}/messages`, {
          method: "POST",
          body: payload,
        });
        await pool.query(
          `UPDATE discord_ticket_panels SET target_channel_id = $2, sent_message_id = $3 WHERE id = $1`,
          [panel.id, chId, sent.id]
        );
        return J({ ok: true, messageId: sent.id, channelId: chId });
      } catch (err) {
        return J({ error: `Discord failed to send panel: ${(err as Error).message}` }, 400);
      }
    }

    case "POST discord-tickets/tickets/close": {
      const cfg = await getDiscordTicketConfig();
      const { id } = z.object({ id: uuid }).parse(body);
      const { rows } = await pool.query(
        `UPDATE discord_tickets
            SET status = 'closed', closed_by_name = $2, closed_at = now()
          WHERE id = $1 AND status = 'open'
      RETURNING *`,
        [id, admin.email]
      );
      const ticket = rows[0];
      if (!ticket) return J({ error: "Ticket not found or already closed." }, 404);

      if (cfg.resolvedBotToken) {
        const numStr = String(ticket.ticket_number).padStart(4, "0");
        const msgs = await fetchAllChannelMessages(cfg.resolvedBotToken, ticket.channel_id).catch(() => []);
        const html = renderTranscriptHtml({
          ticketNumber: ticket.ticket_number,
          panelName: ticket.panel_type === "purchase" ? "Purchase Products" : "Support",
          creatorUsername: ticket.creator_username,
          topic: ticket.topic,
          messages: msgs,
        });
        await pool.query(`UPDATE discord_tickets SET transcript_html = $2, message_count = $3 WHERE id = $1`, [
          ticket.id,
          html,
          msgs.length,
        ]);
        const filename = `transcript-${ticket.panel_type === "purchase" ? "buy" : "ticket"}-${numStr}.html`;
        if (cfg.log_channel_id) {
          await sendDiscordFileMessage(
            cfg.resolvedBotToken,
            cfg.log_channel_id,
            {
              embeds: [
                {
                  title: `📕 Ticket Closed from Admin Panel — #${numStr}`,
                  color: 0xef4444,
                  fields: [
                    { name: "Customer", value: `<@${ticket.creator_discord_id}>`, inline: true },
                    { name: "Closed By", value: admin.email, inline: true },
                    { name: "Messages", value: String(msgs.length), inline: true },
                  ],
                  timestamp: new Date().toISOString(),
                },
              ],
            },
            { name: filename, content: html }
          ).catch(() => null);
        }
        await discordRest(cfg.resolvedBotToken, `/channels/${ticket.channel_id}`, { method: "DELETE" }).catch(() => null);
      }

      return J({ ok: true });
    }

    case "GET giveaways": {
      await ensureGiveawaysSchema();
      await ensureDiscordPosterSchema();
      const origin = getRequestOrigin(req);
      await finalizeExpiredGiveaways(origin);

      const [{ rows: giveaways }, { rows: products }, { rows: webhookPresets }] = await Promise.all([
        pool.query(
          `SELECT g.*, p.name AS product_name,
                  (SELECT count(*)::int FROM giveaway_entries e WHERE e.giveaway_id = g.id) AS entry_count,
                  COALESCE(
                    (SELECT json_agg(
                       json_build_object(
                         'id', w.id,
                         'display_name', w.display_name,
                         'discord_id', w.discord_id,
                         'won_key_code', w.won_key_code,
                         'dm_delivered', w.dm_delivered,
                         'rerolled', w.rerolled
                       ) ORDER BY w.created_at ASC
                     ) FROM giveaway_winners w WHERE w.giveaway_id = g.id),
                    '[]'::json
                  ) AS winners
             FROM giveaways g
             LEFT JOIN products p ON p.id = g.product_id
            ORDER BY (g.status = 'active') DESC, g.created_at DESC
            LIMIT 50`
        ),
        pool.query(`SELECT id, name FROM products WHERE available = true ORDER BY name ASC`),
        pool.query(`SELECT id, label, webhook_masked FROM discord_webhook_presets ORDER BY created_at DESC`),
      ]);
      return J({ giveaways, products, webhookPresets });
    }

    case "GET giveaways/entries": {
      await ensureGiveawaysSchema();
      const url = new URL(req.url);
      const id = uuid.parse(url.searchParams.get("id"));
      const { rows } = await pool.query(
        `SELECT id, user_id, discord_id, display_name, source, weight, created_at
           FROM giveaway_entries
          WHERE giveaway_id = $1
          ORDER BY created_at DESC
          LIMIT 300`,
        [id]
      );
      return J({ entries: rows });
    }

    case "POST giveaways/entries/remove": {
      await ensureGiveawaysSchema();
      const d = z.object({ giveawayId: uuid, entryId: uuid }).parse(body);
      await pool.query(`DELETE FROM giveaway_entries WHERE id = $1 AND giveaway_id = $2`, [d.entryId, d.giveawayId]);
      const origin = getRequestOrigin(req);
      await updateDiscordGiveawayMessage(d.giveawayId, origin).catch(() => null);
      return J({ ok: true });
    }

    case "POST giveaways/create": {
      await ensureGiveawaysSchema();
      const d = z
        .object({
          title: z.string().min(2).max(160),
          description: z.string().max(2000).default(""),
          prize_type: z.enum(["product", "custom"]).default("product"),
          product_id: uuid.nullish(),
          custom_prize: z.string().max(200).nullish(),
          winner_count: z.number().int().min(1).max(25).default(1),
          duration_minutes: z.number().int().min(1).max(43200).default(1440),
          target_mode: z.enum(["both", "discord", "website"]).default("both"),
          accent_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#38e58c"),
          banner_url: z.string().max(1000).nullish(),
          require_discord_member: z.boolean().default(false),
          required_role_id: z.string().max(40).nullish(),
          bonus_role_id: z.string().max(40).nullish(),
          bonus_multiplier: z.number().int().min(1).max(10).default(2),
          min_redeems: z.number().int().min(0).max(100).default(0),
          auto_deliver_keys: z.boolean().default(true),
          presetId: uuid.nullish(),
          webhookUrl: z.string().max(500).nullish(),
          discord_channel_id: z.string().max(40).nullish(),
        })
        .parse(body);

      if (d.prize_type === "product" && !d.product_id) {
        return J({ error: "Select a product for Product Key prize mode." }, 400);
      }
      if (d.prize_type === "custom" && !d.custom_prize?.trim()) {
        return J({ error: "Enter a custom prize name." }, 400);
      }

      const endsAt = new Date(Date.now() + d.duration_minutes * 60_000);
      const {
        rows: [inserted],
      } = await pool.query(
        `INSERT INTO giveaways (
          title, description, prize_type, product_id, custom_prize, winner_count, target_mode,
          accent_color, banner_url, require_discord_member, required_role_id, bonus_role_id,
          bonus_multiplier, min_redeems, auto_deliver_keys, ends_at, created_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
        RETURNING *`,
        [
          d.title.trim(),
          d.description.trim(),
          d.prize_type,
          d.prize_type === "product" ? d.product_id : null,
          d.prize_type === "custom" ? d.custom_prize?.trim() : null,
          d.winner_count,
          d.target_mode,
          d.accent_color,
          d.banner_url?.trim() || null,
          d.require_discord_member,
          d.required_role_id?.trim() || null,
          d.bonus_role_id?.trim() || null,
          d.bonus_multiplier,
          d.min_redeems,
          d.auto_deliver_keys,
          endsAt.toISOString(),
          admin.id,
        ]
      );

      // Post to Discord if target_mode includes discord
      if (d.target_mode !== "website") {
        const origin = getRequestOrigin(req);
        const cfg = await getDiscordTicketConfig();
        const { rows: fullRows } = await pool.query(
          `SELECT g.*, p.name AS product_name FROM giveaways g LEFT JOIN products p ON p.id = g.product_id WHERE g.id = $1`,
          [inserted.id]
        );
        const gwFull = fullRows[0] as GiveawayRow;
        const payload = buildDiscordGiveawayPayload({ giveaway: gwFull, entryCount: 0, origin });

        let targetWebhook = (d.webhookUrl ?? "").trim();
        if (d.presetId) {
          const { rows: pr } = await pool.query(`SELECT webhook_enc FROM discord_webhook_presets WHERE id = $1 LIMIT 1`, [
            d.presetId,
          ]);
          if (pr[0]) targetWebhook = decrypt(pr[0].webhook_enc).trim();
        }

        try {
          if (targetWebhook && isValidDiscordWebhookUrl(targetWebhook)) {
            const sent = await sendInteractiveViaWebhookUrl({
              webhookUrl: targetWebhook,
              senderName: "KG Keys Giveaways",
              origin,
              payload,
              hasInteractiveButtons: true,
              botToken: cfg.resolvedBotToken,
              applicationId: cfg.application_id,
            });
            await pool.query(
              `UPDATE giveaways SET discord_channel_id = $2, discord_message_id = $3 WHERE id = $1`,
              [inserted.id, sent.channelId, sent.messageId]
            );
          } else if (d.discord_channel_id?.trim() && cfg.resolvedBotToken) {
            const chId = d.discord_channel_id.trim();
            const sent = await discordRest<{ id: string }>(cfg.resolvedBotToken, `/channels/${chId}/messages`, {
              method: "POST",
              body: payload,
            });
            await pool.query(
              `UPDATE giveaways SET discord_channel_id = $2, discord_message_id = $3 WHERE id = $1`,
              [inserted.id, chId, sent.id]
            );
          }
        } catch (err) {
          await pool.query(`DELETE FROM giveaways WHERE id = $1`, [inserted.id]);
          return J({ error: `Discord post failed: ${(err as Error).message}` }, 400);
        }
      }

      return J({ giveaway: inserted }, 201);
    }

    case "POST giveaways/end": {
      const { id } = z.object({ id: uuid }).parse(body);
      const origin = getRequestOrigin(req);
      const res = await finalizeGiveaway(id, origin);
      if (!res) return J({ error: "Giveaway is already ended or not found." }, 400);
      return J(res);
    }

    case "POST giveaways/reroll": {
      const d = z.object({ giveawayId: uuid, winnerId: uuid.nullish() }).parse(body);
      const origin = getRequestOrigin(req);
      try {
        const winner = await rerollGiveawayWinner(d.giveawayId, d.winnerId ?? null, origin);
        return J({ ok: true, winner });
      } catch (err) {
        return J({ error: (err as Error).message }, 400);
      }
    }

    case "POST giveaways/cancel": {
      await ensureGiveawaysSchema();
      const { id } = z.object({ id: uuid }).parse(body);
      await pool.query(`UPDATE giveaways SET status = 'cancelled', ended_at = now() WHERE id = $1`, [id]);
      const origin = getRequestOrigin(req);
      await updateDiscordGiveawayMessage(id, origin).catch(() => null);
      return J({ ok: true });
    }

    case "POST giveaways/delete": {
      await ensureGiveawaysSchema();
      const { id } = z.object({ id: uuid }).parse(body);
      await pool.query(`DELETE FROM giveaways WHERE id = $1`, [id]);
      return J({ ok: true });
    }

    case "POST nftoken/generate": {
      const d = z
        .object({
          cookieText: z.string().min(1).max(100_000),
          detectPlan: z.boolean().optional(),
          label: z.string().max(200).optional(),
        })
        .parse(body);
      try {
        const res = await generateNfTokenFromRaw(d.cookieText, {
          detectPlan: Boolean(d.detectPlan),
          label: d.label,
        });
        return J({ ok: true, ...res });
      } catch (err) {
        return J({ error: (err as Error).message || "Failed to generate NFToken." }, 400);
      }
    }

    case "POST nftoken/generate-batch": {
      const d = z
        .object({
          detectPlan: z.boolean().default(true),
          items: z
            .array(
              z.object({
                id: z.string().min(1).max(80),
                label: z.string().max(200),
                cookieText: z.string().min(1).max(100_000),
              })
            )
            .min(1)
            .max(20),
        })
        .parse(body);

      const results = new Array(d.items.length);
      let cursor = 0;
      const concurrency = Math.min(5, d.items.length);

      await Promise.all(
        Array.from({ length: concurrency }, async () => {
          while (cursor < d.items.length) {
            const idx = cursor++;
            const item = d.items[idx];
            try {
              const res = await generateNfTokenFromRaw(item.cookieText, {
                detectPlan: d.detectPlan,
                label: item.label,
              });
              results[idx] = { id: item.id, label: item.label, ok: true, ...res };
            } catch (err) {
              results[idx] = {
                id: item.id,
                label: item.label,
                ok: false,
                error: (err as Error)?.message || "Invalid or expired cookie",
              };
            }
          }
        })
      );

      return J({ results });
    }

    case "POST nftoken/bulk-stock": {
      const d = z
        .object({
          productId: uuid,
          skipDuplicates: z.boolean().default(true),
          keepCookies: z.boolean().default(true),
          tierLabel: z.string().max(40).optional(),
          entries: z
            .array(
              z.object({
                nfTokenUrl: z.string().regex(/^https?:\/\/(?:www\.)?netflix\.com\/\?nftoken=\S+$/i).max(1000),
                nfCookie: z.string().max(15000).optional(),
              })
            )
            .min(1)
            .max(1000),
        })
        .parse(body);

      const rowsToInsert: { serialized: string; hashBuf: Buffer }[] = [];
      const seenBatch = new Set<string>();
      let inBatchDuplicates = 0;

      for (const entry of d.entries) {
        const serialized = serializePayload({
          nfTokenUrl: entry.nfTokenUrl.trim(),
          ...(d.keepCookies && entry.nfCookie?.trim() ? { nfCookie: entry.nfCookie.trim() } : {}),
        });
        const norm = normalizePayloadForHash(serialized);
        const hashBuf = hmac(norm);
        const hexKey = hashBuf.toString("hex");
        if (d.skipDuplicates && seenBatch.has(hexKey)) {
          inBatchDuplicates++;
          continue;
        }
        seenBatch.add(hexKey);
        rowsToInsert.push({ serialized, hashBuf });
      }

      const db = await pool.connect();
      let added = 0;
      let existingDuplicates = 0;
      try {
        await db.query("BEGIN");
        const existingSet = new Set<string>();
        if (d.skipDuplicates && rowsToInsert.length > 0) {
          const { rows: matches } = await db.query(
            `SELECT DISTINCT payload_hash FROM inventory WHERE product_id = $1 AND payload_hash = ANY($2)`,
            [d.productId, rowsToInsert.map((r) => r.hashBuf)]
          );
          for (const m of matches) {
            if (Buffer.isBuffer(m.payload_hash)) existingSet.add(m.payload_hash.toString("hex"));
          }
        }

        for (const r of rowsToInsert) {
          if (d.skipDuplicates && existingSet.has(r.hashBuf.toString("hex"))) {
            existingDuplicates++;
            continue;
          }
          await db.query(
            `INSERT INTO inventory (product_id, payload_enc, payload_hash) VALUES ($1, $2, $3)`,
            [d.productId, encrypt(r.serialized), r.hashBuf]
          );
          added++;
        }

        if (added > 0) {
          await logStockHistory(db, {
            productId: d.productId,
            adminId: admin.id,
            action: "bulk_added",
            delta: added,
            details: `Bulk NFToken import${d.tierLabel ? ` (${d.tierLabel})` : ""}: ${added} added (${inBatchDuplicates + existingDuplicates} duplicate(s) skipped)`,
          });
        }
        await db.query("COMMIT");
      } catch (e: unknown) {
        await db.query("ROLLBACK").catch(() => {});
        return J({ error: (e as Error).message }, 400);
      } finally {
        db.release();
      }

      return J(
        {
          ok: true,
          added,
          skippedDuplicates: inBatchDuplicates + existingDuplicates,
        },
        201
      );
    }
  }

  return J({ error: "Not found" }, 404);
}

async function handle(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  const method = req.method;
  if (method !== "GET" && !sameOrigin(req)) return J({ error: "Bad origin" }, 403);

  if (method === "POST" && path === "login") {
    const b = z
      .object({
        email: z.string().email("Enter your admin email").max(254),
        password: z.string().min(1).max(128),
      })
      .safeParse(await req.json().catch(() => null));
    if (!b.success) return J({ error: "Enter your admin email and password" }, 400);
    const r = await adminLogin(b.data.email, b.data.password, req);
    if (r.status === "locked") return J({ error: "Too many failed attempts. Try again in 15 minutes." }, 429);
    if (r.status === "requires_2fa") return J({ ok: true, requires2fa: true });
    if (r.status === "authenticated") return J({ ok: true, requires2fa: false });
    return J({ error: "Invalid email or password" }, 401);
  }

  if (method === "POST" && path === "login/verify-2fa") {
    const b = z
      .object({ code: z.string().min(6).max(24) })
      .safeParse(await req.json().catch(() => null));
    if (!b.success) return J({ error: "Enter your 6-digit authenticator or backup code" }, 400);
    const r = await verifyAdmin2FA(b.data.code, req);
    if (r.status === "locked") return J({ error: "Too many failed 2FA attempts. Try again in 15 minutes." }, 429);
    if (r.status === "expired") return J({ error: "2FA session expired. Please enter your password again." }, 401);
    if (r.status === "invalid") return J({ error: "Invalid authenticator or backup code." }, 401);
    return J({ ok: true });
  }

  if (method === "POST" && path === "logout") {
    await adminLogout();
    return J({ ok: true });
  }

  const admin = await getAdmin();
  if (!admin) return J({ error: "Unauthorized" }, 401);

  if (method !== "GET" && admin.role === "support" && !path.startsWith("support/")) {
    return J({ error: "Your role only permits support replies and ticket updates." }, 403);
  }

  const body = method === "GET" ? {} : await req.json().catch(() => ({}));

  try {
    const res = await route(method, path, req, body as Record<string, unknown>, admin);
    if (method !== "GET" && res.status < 400) {
      await audit(admin.id, path, redact(body as Record<string, unknown>), clientIp(req));
      if (path === "stock/bulk-delete-amount" || (path === "stock/history/delete" && (body as { clearAll?: boolean })?.clearAll)) {
        await sendAdminDiscordAlert({
          title: path === "stock/bulk-delete-amount" ? "Bulk Stock Deleted" : "Stock History Cleared",
          description: `Sensitive admin action \`${path}\` executed.`,
          severity: "warn",
          fields: [
            { name: "Admin", value: admin.email, inline: true },
            { name: "IP", value: clientIp(req) ?? "local", inline: true },
          ],
        });
      }
    }
    return res;
  } catch (e: unknown) {
    if (e instanceof z.ZodError) {
      return J({ error: `${e.issues[0].path.join(".") || "Input"}: ${e.issues[0].message}` }, 400);
    }
    const pgErr = e as { code?: string };
    if (pgErr?.code === "23505") return J({ error: "That already exists" }, 409);
    if (pgErr?.code === "23503") {
      return J({ error: "That item is referenced by existing records. Disable it instead of deleting." }, 409);
    }
    console.error("admin api error:", path, e);
    return J({ error: "Server error" }, 500);
  }
}

export { handle as GET, handle as POST };
