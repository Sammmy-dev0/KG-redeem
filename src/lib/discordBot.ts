import { createPublicKey, verify as cryptoVerify } from "node:crypto";
import { pool } from "./db";
import { decrypt, encrypt } from "./crypto";
import {
  FIXED_DISCORD_AVATAR_PATH,
  hexToDiscordColor,
  parseButtonEmoji,
  resolveDiscordImageUrl,
  type PosterButtonInput,
} from "./discordPoster";
import { normalizePurchaseUrl } from "./products";

const DISCORD_API = "https://discord.com/api/v10";

// Ed25519 ASN.1 SubjectPublicKeyInfo header (12 bytes before 32-byte raw key)
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export const PERM_ADMINISTRATOR = 1n << 3n;
export const PERM_MANAGE_CHANNELS = 1n << 4n;
export const PERM_MANAGE_GUILD = 1n << 5n;
export const PERM_VIEW_CHANNEL = 1n << 10n;
export const PERM_SEND_MESSAGES = 1n << 11n;
export const PERM_MANAGE_MESSAGES = 1n << 13n;
export const PERM_EMBED_LINKS = 1n << 14n;
export const PERM_ATTACH_FILES = 1n << 15n;
export const PERM_READ_MESSAGE_HISTORY = 1n << 16n;

export const CREATOR_CHANNEL_ALLOW = (
  PERM_VIEW_CHANNEL |
  PERM_SEND_MESSAGES |
  PERM_EMBED_LINKS |
  PERM_ATTACH_FILES |
  PERM_READ_MESSAGE_HISTORY
).toString();

export const STAFF_CHANNEL_ALLOW = (
  PERM_VIEW_CHANNEL |
  PERM_SEND_MESSAGES |
  PERM_MANAGE_MESSAGES |
  PERM_EMBED_LINKS |
  PERM_ATTACH_FILES |
  PERM_READ_MESSAGE_HISTORY
).toString();

export const BOT_CHANNEL_ALLOW = (
  PERM_VIEW_CHANNEL |
  PERM_SEND_MESSAGES |
  PERM_MANAGE_CHANNELS |
  PERM_MANAGE_MESSAGES |
  PERM_EMBED_LINKS |
  PERM_ATTACH_FILES |
  PERM_READ_MESSAGE_HISTORY
).toString();

export type PanelSection = {
  text: string;
  dividerAfter: boolean;
};

export type PanelTopic = {
  value: string;
  label: string;
  description?: string;
  emoji?: string;
};

export type ExtraTicketButton = {
  panel_id: string;
  label: string;
  emoji?: string;
  style?: number;
};

export type DiscordTicketPanel = {
  id: string;
  name: string;
  panel_type: "support" | "purchase";
  target_channel_id: string | null;
  target_webhook_masked?: string | null;
  sent_message_id: string | null;
  sender_name?: string;
  accent_color: string;
  title: string;
  banner_url: string | null;
  sections: PanelSection[];
  button_label: string;
  button_emoji: string;
  button_style?: number;
  extra_buttons?: ExtraTicketButton[];
  link_buttons: PosterButtonInput[];
  modal_title: string;
  field1_label: string;
  field1_placeholder: string | null;
  field1_required: boolean;
  field2_label: string;
  field2_placeholder: string | null;
  field2_required: boolean;
  topics: PanelTopic[];
  welcome_title: string;
  welcome_description: string;
  category_id: string | null;
  created_at: string;
};

export type DiscordTicketConfigRow = {
  application_id: string;
  guild_id: string;
  public_key: string;
  bot_token_enc: Buffer | null;
  bot_token_masked: string | null;
  support_category_id: string | null;
  purchase_category_id: string | null;
  log_channel_id: string | null;
  notify_channel_id: string | null;
  staff_role_ids: string[];
  max_open_per_user: number;
  channel_name_format: string;
  auto_dm_transcript: boolean;
  next_ticket_number: number;
};

let ticketSchemaPromise: Promise<void> | null = null;

export function ensureDiscordTicketsSchema() {
  if (!ticketSchemaPromise) {
    ticketSchemaPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS discord_ticket_config (
          id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
          application_id text NOT NULL DEFAULT '',
          guild_id text NOT NULL DEFAULT '',
          public_key text NOT NULL DEFAULT '',
          bot_token_enc bytea,
          bot_token_masked text,
          support_category_id text,
          purchase_category_id text,
          log_channel_id text,
          notify_channel_id text,
          staff_role_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
          max_open_per_user integer NOT NULL DEFAULT 1,
          channel_name_format text NOT NULL DEFAULT '{prefix}-{number}-{username}',
          auto_dm_transcript boolean NOT NULL DEFAULT true,
          next_ticket_number integer NOT NULL DEFAULT 1,
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS discord_ticket_panels (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          name text NOT NULL,
          panel_type text NOT NULL DEFAULT 'support',
          target_channel_id text,
          target_webhook_masked text,
          sent_message_id text,
          sender_name text NOT NULL DEFAULT 'Kami Games Keys',
          accent_color text NOT NULL DEFAULT '#6c5ce7',
          title text NOT NULL DEFAULT '',
          banner_url text,
          sections jsonb NOT NULL DEFAULT '[]'::jsonb,
          button_label text NOT NULL DEFAULT 'Support',
          button_emoji text NOT NULL DEFAULT '🎟️',
          button_style integer NOT NULL DEFAULT 1,
          extra_buttons jsonb NOT NULL DEFAULT '[]'::jsonb,
          link_buttons jsonb NOT NULL DEFAULT '[]'::jsonb,
          modal_title text NOT NULL DEFAULT 'Open a ticket',
          field1_label text NOT NULL DEFAULT 'Order / Key / Product (optional)',
          field1_placeholder text,
          field1_required boolean NOT NULL DEFAULT false,
          field2_label text NOT NULL DEFAULT 'How can we help?',
          field2_placeholder text,
          field2_required boolean NOT NULL DEFAULT true,
          topics jsonb NOT NULL DEFAULT '[]'::jsonb,
          welcome_title text NOT NULL DEFAULT 'Ticket Opened',
          welcome_description text NOT NULL DEFAULT 'Staff will be with you shortly, please enter the details.',
          category_id text,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS discord_tickets (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          ticket_number integer NOT NULL,
          panel_id uuid REFERENCES discord_ticket_panels(id) ON DELETE SET NULL,
          panel_type text NOT NULL DEFAULT 'support',
          guild_id text NOT NULL,
          channel_id text UNIQUE NOT NULL,
          welcome_message_id text,
          creator_discord_id text NOT NULL,
          creator_username text NOT NULL,
          topic text,
          field1_value text,
          field2_value text,
          added_member_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
          claimed_by_id text,
          claimed_by_name text,
          status text NOT NULL DEFAULT 'open',
          closed_by_id text,
          closed_by_name text,
          transcript_html text,
          message_count integer NOT NULL DEFAULT 0,
          created_at timestamptz NOT NULL DEFAULT now(),
          closed_at timestamptz
        )
      `);

      await pool.query(`ALTER TABLE discord_ticket_config ADD COLUMN IF NOT EXISTS linked_default_panels boolean NOT NULL DEFAULT false`);
      await pool.query(`ALTER TABLE discord_ticket_panels ADD COLUMN IF NOT EXISTS target_webhook_masked text`);
      await pool.query(`ALTER TABLE discord_ticket_panels ADD COLUMN IF NOT EXISTS sender_name text NOT NULL DEFAULT 'Kami Games Keys'`);
      await pool.query(`ALTER TABLE discord_ticket_panels ADD COLUMN IF NOT EXISTS button_style integer NOT NULL DEFAULT 1`);
      await pool.query(`ALTER TABLE discord_ticket_panels ADD COLUMN IF NOT EXISTS extra_buttons jsonb NOT NULL DEFAULT '[]'::jsonb`);

      // One-time upgrade: if Support & Purchase panels were seeded before extra_buttons existed, link Purchase onto Support panel once
      await pool.query(`
        UPDATE discord_ticket_panels AS sup
           SET extra_buttons = jsonb_build_array(
                 jsonb_build_object(
                   'panel_id', pur.id::text,
                   'label', 'Purchase Products',
                   'emoji', '🛒',
                   'style', 3
                 )
               )
          FROM discord_ticket_panels AS pur
         WHERE sup.name = 'KG Keys Support'
           AND pur.panel_type = 'purchase'
           AND sup.extra_buttons = '[]'::jsonb
           AND COALESCE((SELECT linked_default_panels FROM discord_ticket_config WHERE id = 1), false) = false
      `);
      await pool.query(`UPDATE discord_ticket_config SET linked_default_panels = true WHERE id = 1`);

      const appId = process.env.DISCORD_CLIENT_ID?.trim() || "1583802496714014813";
      const guildId = process.env.DISCORD_GUILD_ID?.trim() || "1384473347701604402";
      const pubKey = process.env.DISCORD_PUBLIC_KEY?.trim() || "";
      await pool.query(
        `INSERT INTO discord_ticket_config (id, application_id, guild_id, public_key)
         VALUES (1, $1, $2, $3)
         ON CONFLICT (id) DO NOTHING`,
        [appId, guildId, pubKey]
      );

      const { rows: existingPanels } = await pool.query(`SELECT id FROM discord_ticket_panels LIMIT 1`);
      if (!existingPanels[0]) {
        const purchaseSections: PanelSection[] = [
          {
            text: "- Instant Key & Account Delivery\n- Warranty Included on Every Product\n- Fast Support After Purchase\n\n### Payments we accept\n- Credit/Debit Card\n- Rewarble Visa Gift Card\n- Crypto: BTC, LTC, ETH, SOL, USDT, USDC",
            dividerAfter: false,
          },
        ];

        const {
          rows: [purchasePanelRow],
        } = await pool.query(
          `INSERT INTO discord_ticket_panels (
            name, panel_type, accent_color, title, sections, button_label, button_emoji, button_style,
            link_buttons, modal_title, field1_label, field1_placeholder, field1_required,
            field2_label, field2_placeholder, field2_required, topics,
            welcome_title, welcome_description
          ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18,$19)
          RETURNING id`,
          [
            "Purchase Products",
            "purchase",
            "#e50914",
            "PURCHASE PRODUCTS",
            JSON.stringify(purchaseSections),
            "Purchase",
            "🛒",
            3,
            JSON.stringify([]),
            "Purchase Ticket Information",
            "What do you wanna buy?",
            "e.g. Spotify Lifetime key ($19.99) or Netflix Premium",
            true,
            "Payment method / quantity (optional)",
            "e.g. Crypto USDT · 1x key",
            false,
            JSON.stringify([]),
            "You opened Purchase Products ticket",
            "Staff will be with you shortly please enter the details.",
          ]
        );

        const supportSections: PanelSection[] = [
          {
            text: "### 🎟️ Need help or want to buy from KG Keys?\nChoose **Purchase** to buy a key with our team, or **Support** to get help with an existing key or order.",
            dividerAfter: true,
          },
          {
            text: "**Ticket Options**\n🛒 **Purchase:** Buy Netflix, Spotify & product keys directly\n🔑 **Key redemption:** Activation keys, redeem steps, TV login\n🔄 **Account replacement:** Warranty & daily replacements\n💳 **Payments & orders:** Orders, missing keys, billing",
            dividerAfter: true,
          },
          {
            text: "**Before you open one**\n- Already bought a key? [View My Inventory](https://kg-redeem.vercel.app/dashboard/inventory).\n- Website & FAQ: [kg-redeem.vercel.app](https://kg-redeem.vercel.app).",
            dividerAfter: false,
          },
        ];

        const supportTopics: PanelTopic[] = [
          { value: "General question", label: "General question", description: "How KG Keys works, before you start", emoji: "❓" },
          { value: "Key redemption", label: "Key redemption", description: "Activation keys, redeem steps, TV login", emoji: "🔑" },
          { value: "Payments & orders", label: "Payments & orders", description: "Orders, missing keys, billing", emoji: "💳" },
          { value: "Account replacement", label: "Account replacement", description: "Warranty & daily replacement help", emoji: "🔄" },
          { value: "Bug report", label: "Bug report", description: "Something does not work as it should", emoji: "⚠️" },
        ];

        await pool.query(
          `INSERT INTO discord_ticket_panels (
            name, panel_type, accent_color, title, sections, button_label, button_emoji, button_style,
            extra_buttons, link_buttons, modal_title, field1_label, field1_placeholder, field1_required,
            field2_label, field2_placeholder, field2_required, topics,
            welcome_title, welcome_description
          ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19,$20)`,
          [
            "KG Keys Main Panel (Purchase + Support)",
            "support",
            "#6c5ce7",
            "KG Keys Ticket Panel",
            JSON.stringify(supportSections),
            "Support",
            "🎟️",
            1,
            JSON.stringify([
              {
                panel_id: purchasePanelRow.id,
                label: "Purchase",
                emoji: "🛒",
                style: 3,
              },
            ]),
            JSON.stringify([{ emoji: "🌐", label: "kg-redeem.vercel.app", url: "https://kg-redeem.vercel.app" }]),
            "Open a ticket",
            "Order / Key / Product (optional)",
            "Paste your key ID or product name so we can find it",
            false,
            "How can we help?",
            "What happened, and what you already tried",
            true,
            JSON.stringify(supportTopics),
            "Support Ticket Opened",
            "Staff will be with you shortly. Please share any screenshots or extra details here.",
          ]
        );
      }
    })().catch((err) => {
      ticketSchemaPromise = null;
      throw err;
    });
  }
  return ticketSchemaPromise;
}

export function maskBotToken(token: string): string {
  const s = token.trim();
  if (s.length <= 12) return "••••••••";
  return `${s.slice(0, 8)}••••••••••${s.slice(-6)}`;
}

let runtimeConfigCache: {
  value: DiscordTicketConfigRow & { resolvedBotToken: string | null; resolvedPublicKey: string };
  exp: number;
} | null = null;
const panelCache = new Map<string, { panel: DiscordTicketPanel; exp: number }>();

export function invalidateDiscordBotCache(panelId?: string) {
  runtimeConfigCache = null;
  if (panelId) panelCache.delete(panelId);
  else panelCache.clear();
}

function hydrateTicketConfigRow(
  row: DiscordTicketConfigRow | undefined
): DiscordTicketConfigRow & { resolvedBotToken: string | null; resolvedPublicKey: string } {
  let token: string | null = null;
  if (row?.bot_token_enc) {
    try {
      token = decrypt(row.bot_token_enc).trim();
    } catch {
      token = null;
    }
  }
  if (!token && process.env.DISCORD_BOT_TOKEN?.trim()) {
    token = process.env.DISCORD_BOT_TOKEN.trim();
  }
  const publicKey = row?.public_key?.trim() || process.env.DISCORD_PUBLIC_KEY?.trim() || "";
  return {
    ...(row as DiscordTicketConfigRow),
    staff_role_ids: Array.isArray(row?.staff_role_ids) ? row.staff_role_ids : [],
    resolvedBotToken: token,
    resolvedPublicKey: publicKey,
  };
}

export async function getDiscordTicketConfig(): Promise<
  DiscordTicketConfigRow & { resolvedBotToken: string | null; resolvedPublicKey: string }
> {
  await ensureDiscordTicketsSchema();
  const { rows } = await pool.query(`SELECT * FROM discord_ticket_config WHERE id = 1`);
  const hydrated = hydrateTicketConfigRow(rows[0] as DiscordTicketConfigRow | undefined);
  runtimeConfigCache = { value: hydrated, exp: Date.now() + 20_000 };
  return hydrated;
}

/** Fast hot-path loader for Discord Interactions: uses 20s memory cache and 1 single SELECT (no DDL). */
export async function getDiscordTicketConfigFast(): Promise<
  DiscordTicketConfigRow & { resolvedBotToken: string | null; resolvedPublicKey: string }
> {
  if (runtimeConfigCache && runtimeConfigCache.exp > Date.now()) {
    return runtimeConfigCache.value;
  }
  try {
    const { rows } = await pool.query(`SELECT * FROM discord_ticket_config WHERE id = 1 LIMIT 1`);
    if (rows[0]) {
      const hydrated = hydrateTicketConfigRow(rows[0] as DiscordTicketConfigRow);
      runtimeConfigCache = { value: hydrated, exp: Date.now() + 20_000 };
      return hydrated;
    }
  } catch {
    // Table missing on fresh deploy -> fall back cleanly to schema initialization
  }
  return getDiscordTicketConfig();
}

export async function getTicketOpenContextFast(
  panelId: string,
  creatorDiscordId: string,
  maxOpenPerUser: number
): Promise<{ panel: DiscordTicketPanel | undefined; openChannelIds: string[] }> {
  const cached = panelCache.get(panelId);
  const now = Date.now();
  if (cached && cached.exp > now) {
    if (maxOpenPerUser <= 0) {
      return { panel: cached.panel, openChannelIds: [] };
    }
    const { rows } = await pool.query(
      `SELECT channel_id FROM discord_tickets WHERE creator_discord_id = $1 AND status = 'open' ORDER BY created_at DESC`,
      [creatorDiscordId]
    );
    return {
      panel: cached.panel,
      openChannelIds: rows.map((r) => String(r.channel_id)),
    };
  }

  const { rows } = await pool.query(
    `SELECT
       (SELECT row_to_json(p) FROM discord_ticket_panels p WHERE p.id = $1::uuid LIMIT 1) AS panel,
       COALESCE(
         (SELECT json_agg(t.channel_id ORDER BY t.created_at DESC)
            FROM discord_tickets t
           WHERE t.creator_discord_id = $2 AND t.status = 'open'),
         '[]'::json
       ) AS open_channels`,
    [panelId, creatorDiscordId]
  );
  const panel = rows[0]?.panel as DiscordTicketPanel | undefined;
  if (panel) {
    panelCache.set(panelId, { panel, exp: now + 20_000 });
  }
  const openChannelIds = Array.isArray(rows[0]?.open_channels)
    ? (rows[0].open_channels as unknown[]).map(String)
    : [];
  return { panel, openChannelIds };
}

export async function getDiscordPublicKeyFast(): Promise<string> {
  const cfg = await getDiscordTicketConfigFast();
  return cfg.resolvedPublicKey;
}

export function verifyDiscordSignature(
  rawBody: string,
  signatureHex: string | null,
  timestamp: string | null,
  publicKeyHex: string
): boolean {
  if (!signatureHex || !timestamp || !publicKeyHex) return false;
  try {
    const pubBytes = Buffer.from(publicKeyHex.trim(), "hex");
    const sigBytes = Buffer.from(signatureHex.trim(), "hex");
    if (pubBytes.length !== 32 || sigBytes.length !== 64) return false;
    const key = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, pubBytes]),
      format: "der",
      type: "spki",
    });
    return cryptoVerify(null, Buffer.from(timestamp + rawBody, "utf8"), key, sigBytes);
  } catch {
    return false;
  }
}

export async function discordRest<T = unknown>(
  botToken: string,
  path: string,
  options: {
    method?: string;
    body?: unknown;
    formData?: FormData;
  } = {}
): Promise<T> {
  const method = options.method || "GET";
  const headers: Record<string, string> = {
    Authorization: `Bot ${botToken}`,
  };
  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  const res = await fetch(`${DISCORD_API}${path}`, {
    method,
    headers,
    body,
    signal: AbortSignal.timeout(8000),
  });

  if (res.status === 204) return {} as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      (data as { message?: string } | null)?.message ||
      `Discord API error HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export async function sendDiscordFileMessage(
  botToken: string,
  channelId: string,
  payload: Record<string, unknown>,
  file: { name: string; content: string; contentType?: string }
) {
  const fd = new FormData();
  fd.append("payload_json", JSON.stringify(payload));
  fd.append(
    "files[0]",
    new Blob([file.content], { type: file.contentType || "text/html; charset=utf-8" }),
    file.name
  );
  return discordRest<{ id: string }>(botToken, `/channels/${channelId}/messages`, {
    method: "POST",
    formData: fd,
  });
}

type ModalComponentNode = {
  type?: number;
  custom_id?: string;
  value?: string;
  values?: string[];
  component?: ModalComponentNode;
  components?: ModalComponentNode[];
};

export function extractModalValues(components: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(components)) return out;

  const visit = (node: ModalComponentNode | null | undefined) => {
    if (!node || typeof node !== "object") return;
    if (node.custom_id) {
      if (Array.isArray(node.values) && node.values.length > 0) {
        out[node.custom_id] = node.values.join(", ");
      } else if (typeof node.value === "string") {
        out[node.custom_id] = node.value.trim();
      }
    }
    if (node.component) visit(node.component);
    if (Array.isArray(node.components)) {
      for (const child of node.components) visit(child);
    }
  };

  for (const item of components as ModalComponentNode[]) visit(item);
  return out;
}

export function slugChannelPart(raw: string, fallback = "user"): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (cleaned || fallback).slice(0, 28);
}

export function formatTicketChannelName(
  format: string,
  ticketNumber: number,
  panelType: "support" | "purchase",
  username: string
): string {
  const prefix = panelType === "purchase" ? "buy" : "ticket";
  const num = String(ticketNumber).padStart(4, "0");
  const userSlug = slugChannelPart(username, "user");
  const raw = (format || "{prefix}-{number}-{username}")
    .replace(/\{prefix\}/gi, prefix)
    .replace(/\{number\}/gi, num)
    .replace(/\{username\}/gi, userSlug);
  return slugChannelPart(raw, `${prefix}-${num}`).slice(0, 90);
}

export function memberIsStaff(
  member: { permissions?: string; roles?: string[] } | undefined,
  staffRoleIds: string[]
): boolean {
  if (!member) return false;
  if (member.permissions) {
    try {
      const perms = BigInt(member.permissions);
      if ((perms & PERM_ADMINISTRATOR) !== 0n || (perms & PERM_MANAGE_GUILD) !== 0n) {
        return true;
      }
    } catch {
      // ignore invalid permission bitfield
    }
  }
  const memberRoles = Array.isArray(member.roles) ? member.roles : [];
  return staffRoleIds.some((r) => memberRoles.includes(r));
}

export function buildTicketPanelPayload(panel: DiscordTicketPanel, origin: string) {
  const baseOrigin = origin.replace(/\/$/, "");
  const banner = resolveDiscordImageUrl(panel.banner_url, baseOrigin);
  const accent = hexToDiscordColor(panel.accent_color || "#6c5ce7");
  const openEmoji = parseButtonEmoji(panel.button_emoji || "🎟️");
  const primaryStyle = [1, 2, 3, 4].includes(Number(panel.button_style)) ? Number(panel.button_style) : 1;

  const openBtn = {
    type: 2,
    style: primaryStyle,
    custom_id: `kg_tkt:open:${panel.id}`,
    label: (panel.button_label || "Open a ticket").slice(0, 80),
    ...(openEmoji ? { emoji: openEmoji } : {}),
  };

  const extraTicketBtns = (panel.extra_buttons ?? [])
    .filter((b) => b.panel_id && b.label?.trim())
    .slice(0, 3)
    .map((b) => {
      const emoji = parseButtonEmoji(b.emoji);
      const st = [1, 2, 3, 4].includes(Number(b.style)) ? Number(b.style) : 3;
      return {
        type: 2,
        style: st,
        custom_id: `kg_tkt:open:${b.panel_id}`,
        label: b.label.trim().slice(0, 80),
        ...(emoji ? { emoji } : {}),
      };
    });

  const linkBtns = (panel.link_buttons ?? [])
    .filter((b) => b.label?.trim() && b.url?.trim())
    .slice(0, 4)
    .map((b) => {
      const norm = normalizePurchaseUrl(b.url);
      if (!norm) throw new Error(`Button "${b.label}" needs a valid URL.`);
      const fullUrl = norm.startsWith("/") ? `${baseOrigin}${norm}` : norm;
      const emoji = parseButtonEmoji(b.emoji);
      return {
        type: 2,
        style: 5,
        label: b.label.trim().slice(0, 80),
        url: fullUrl,
        ...(emoji ? { emoji } : {}),
      };
    });

  const allButtons = [...extraTicketBtns, openBtn, ...linkBtns].slice(0, 5);

  if (panel.panel_type === "support") {
    const innerComponents: unknown[] = [];
    if (banner) {
      innerComponents.push({
        type: 12, // Media Gallery
        items: [{ media: { url: banner } }],
      });
    }
    const sections = (panel.sections ?? []).filter((s) => s.text?.trim());
    if (sections.length === 0) {
      innerComponents.push({
        type: 10,
        content: `### ${panel.title || panel.name}\nClick **${panel.button_label || "Open a ticket"}** below to reach our team.`,
      });
    } else {
      for (const sec of sections) {
        innerComponents.push({ type: 10, content: sec.text.slice(0, 4000) });
        if (sec.dividerAfter) {
          innerComponents.push({ type: 14, divider: true, spacing: 1 });
        }
      }
    }
    innerComponents.push({
      type: 1,
      components: allButtons,
    });

    return {
      flags: 32768, // IS_COMPONENTS_V2
      components: [
        {
          type: 17, // Container
          accent_color: accent,
          components: innerComponents,
        },
      ],
    };
  }

  // Purchase / Embed Panel
  const combinedDesc = (panel.sections ?? [])
    .map((s) => s.text?.trim())
    .filter(Boolean)
    .join("\n\n");

  return {
    embeds: [
      {
        title: (panel.title || panel.name).slice(0, 256),
        description: combinedDesc.slice(0, 4096) || "Click a button below to open a ticket.",
        color: accent,
        ...(banner ? { image: { url: banner } } : {}),
      },
    ],
    components: [
      {
        type: 1,
        components: allButtons,
      },
    ],
  };
}

/**
 * Sends a message via a Discord Webhook URL while seamlessly supporting interactive custom_id buttons.
 * If the supplied webhook is manually created (not app-owned) and interactive buttons are included,
 * inspects the webhook's channel_id and auto-reuses/creates an application-owned webhook (via Bot Token)
 * so both the KG Keys custom avatar/name AND working interactive buttons render in Discord.
 */
export async function sendInteractiveViaWebhookUrl(args: {
  webhookUrl: string;
  senderName?: string;
  origin: string;
  payload: Record<string, unknown>;
  hasInteractiveButtons: boolean;
  botToken?: string | null;
  applicationId?: string | null;
}): Promise<{ messageId: string | null; channelId: string | null }> {
  const baseOrigin = args.origin.replace(/\/$/, "");
  const avatarUrl = `${baseOrigin}${FIXED_DISCORD_AVATAR_PATH}`;
  const webhookPayload = {
    username: args.senderName?.trim().slice(0, 80) || "Kami Games Keys",
    avatar_url: avatarUrl,
    ...args.payload,
  };

  // Fetch webhook metadata first to discover channel_id & application_id
  const whRes = await fetch(args.webhookUrl.trim(), { signal: AbortSignal.timeout(8000) });
  if (!whRes.ok) {
    throw new Error(`Invalid or expired Discord Webhook URL (HTTP ${whRes.status}).`);
  }
  const whInfo = (await whRes.json()) as {
    id?: string;
    token?: string;
    channel_id?: string;
    application_id?: string | null;
  };
  const channelId = whInfo.channel_id ?? null;

  const postToWebhook = async (rawWhUrl: string) => {
    const u = new URL(rawWhUrl);
    u.searchParams.set("with_components", "true");
    u.searchParams.set("wait", "true");
    const r = await fetch(u.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(webhookPayload),
      signal: AbortSignal.timeout(8000),
    });
    const d = (await r.json().catch(() => null)) as { id?: string; message?: string } | null;
    if (!r.ok) {
      throw new Error(d?.message || `Discord webhook returned HTTP ${r.status}`);
    }
    return { messageId: d?.id ?? null, channelId };
  };

  if (!args.hasInteractiveButtons) {
    return postToWebhook(args.webhookUrl.trim());
  }

  // Interactive custom_id buttons require an application-owned webhook or Bot Token
  if (args.applicationId && whInfo.application_id === args.applicationId) {
    return postToWebhook(args.webhookUrl.trim());
  }

  if (!args.botToken || !channelId) {
    throw new Error(
      "Interactive ticket buttons require your Bot Token saved in Discord Tickets → Bot Setup (so your KG Bot can handle clicks and create private channels)."
    );
  }

  // Try creating or reusing an app-owned webhook in the target channel so custom avatar + username still apply!
  try {
    const chHooks = await discordRest<
      Array<{ id: string; token?: string; application_id?: string | null; name?: string }>
    >(args.botToken, `/channels/${channelId}/webhooks`);

    let appHook = chHooks.find(
      (h) => (!args.applicationId || h.application_id === args.applicationId) && Boolean(h.token)
    );
    if (!appHook) {
      appHook = await discordRest<{ id: string; token?: string }>(
        args.botToken,
        `/channels/${channelId}/webhooks`,
        { method: "POST", body: { name: "KG Keys Ticket Bot" } }
      );
    }
    if (appHook?.id && appHook?.token) {
      return await postToWebhook(`https://discord.com/api/v10/webhooks/${appHook.id}/${appHook.token}`);
    }
  } catch {
    // Fallback cleanly to Bot message post if Bot doesn't have MANAGE_WEBHOOKS yet
  }

  const sent = await discordRest<{ id?: string }>(args.botToken, `/channels/${channelId}/messages`, {
    method: "POST",
    body: args.payload,
  });
  return { messageId: sent.id ?? null, channelId };
}

export function buildOpenTicketModal(panel: DiscordTicketPanel, productContext?: string) {
  const modalComponents: unknown[] = [];

  if (panel.panel_type === "support" && Array.isArray(panel.topics) && panel.topics.length > 0) {
    modalComponents.push({
      type: 18,
      label: "Topic",
      description: "Pick what best describes your request",
      component: {
        type: 3,
        custom_id: "topic",
        placeholder: "Pick a topic",
        required: true,
        options: panel.topics.slice(0, 25).map((t) => {
          const emoji = parseButtonEmoji(t.emoji);
          return {
            label: t.label.slice(0, 100),
            value: (t.value || t.label).slice(0, 100),
            ...(t.description ? { description: t.description.slice(0, 100) } : {}),
            ...(emoji ? { emoji } : {}),
          };
        }),
      },
    });
  }

  if (panel.field1_label?.trim()) {
    modalComponents.push({
      type: 18,
      label: panel.field1_label.trim().slice(0, 45),
      ...(panel.field1_placeholder?.trim()
        ? { description: panel.field1_placeholder.trim().slice(0, 100) }
        : {}),
      component: {
        type: 4,
        custom_id: "field1",
        style: panel.panel_type === "purchase" ? 2 : 1,
        required: Boolean(panel.field1_required),
        max_length: panel.panel_type === "purchase" ? 1000 : 250,
        ...(productContext
          ? { value: productContext.slice(0, 200) }
          : panel.field1_placeholder
            ? { placeholder: panel.field1_placeholder.slice(0, 100) }
            : {}),
      },
    });
  }

  if (panel.field2_label?.trim()) {
    modalComponents.push({
      type: 18,
      label: panel.field2_label.trim().slice(0, 45),
      ...(panel.field2_placeholder?.trim()
        ? { description: panel.field2_placeholder.trim().slice(0, 100) }
        : {}),
      component: {
        type: 4,
        custom_id: "field2",
        style: panel.panel_type === "purchase" ? 1 : 2,
        required: Boolean(panel.field2_required),
        max_length: 1500,
        ...(panel.field2_placeholder ? { placeholder: panel.field2_placeholder.slice(0, 100) } : {}),
      },
    });
  }

  return {
    type: 9,
    data: {
      custom_id: `kg_tkt:submit:${panel.id}`,
      title: (panel.modal_title || "Open a ticket").slice(0, 45),
      components: modalComponents.slice(0, 5),
    },
  };
}

export function buildWelcomeEmbedPayload(args: {
  ticketId: string;
  ticketNumber: number;
  panel: Pick<DiscordTicketPanel, "name" | "panel_type" | "accent_color" | "field1_label" | "field2_label" | "welcome_title" | "welcome_description">;
  creatorDiscordId: string;
  staffRoleIds: string[];
  topic?: string | null;
  field1Value?: string | null;
  field2Value?: string | null;
  claimedById?: string | null;
}) {
  const numStr = String(args.ticketNumber).padStart(4, "0");
  const roleMentions = args.staffRoleIds.map((id) => `<@&${id}>`).join(" ");
  const content = [roleMentions, `<@${args.creatorDiscordId}>`].filter(Boolean).join(" ");

  const fields: Array<{ name: string; value: string; inline?: boolean }> = [
    { name: "Ticket", value: `#${numStr}`, inline: true },
    { name: "Opened By", value: `<@${args.creatorDiscordId}>`, inline: true },
    {
      name: "Claimed By",
      value: args.claimedById ? `<@${args.claimedById}>` : "Unclaimed",
      inline: true,
    },
  ];

  if (args.topic) {
    fields.push({ name: "Topic", value: args.topic.slice(0, 1024), inline: true });
  }
  if (args.field1Value) {
    fields.push({
      name: (args.panel.field1_label || "Details").slice(0, 256),
      value: args.field1Value.slice(0, 1024),
      inline: false,
    });
  }
  if (args.field2Value) {
    fields.push({
      name: (args.panel.field2_label || "Additional Info").slice(0, 256),
      value: args.field2Value.slice(0, 1024),
      inline: false,
    });
  }

  return {
    content,
    embeds: [
      {
        title: `${args.panel.welcome_title || `Ticket #${numStr}`}`.slice(0, 256),
        description: (args.panel.welcome_description || "Staff will be with you shortly.").slice(0, 4096),
        color: hexToDiscordColor(args.panel.accent_color || "#6c5ce7"),
        fields,
        footer: { text: `KG Keys Ticket Bot · #${numStr}` },
        timestamp: new Date().toISOString(),
      },
    ],
    components: [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 3, // Success Green
            custom_id: `kg_tkt:claim:${args.ticketId}`,
            label: args.claimedById ? "Claimed" : "Claim",
            emoji: { name: "✋" },
            disabled: Boolean(args.claimedById),
          },
          {
            type: 2,
            style: 4, // Danger Red
            custom_id: `kg_tkt:close_ask:${args.ticketId}`,
            label: "Close",
            emoji: { name: "🔒" },
          },
          {
            type: 2,
            style: 2, // Secondary Grey
            custom_id: `kg_tkt:add_ask:${args.ticketId}`,
            label: "Add Member",
            emoji: { name: "➕" },
          },
          {
            type: 2,
            style: 2,
            custom_id: `kg_tkt:rem_ask:${args.ticketId}`,
            label: "Remove Member",
            emoji: { name: "➖" },
          },
          {
            type: 2,
            style: 1, // Primary Blurple
            custom_id: `kg_tkt:dm_tx:${args.ticketId}`,
            label: "DM Transcript",
            emoji: { name: "📩" },
          },
        ],
      },
    ],
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type DiscordMessageForTranscript = {
  id: string;
  timestamp: string;
  content: string;
  author?: { id?: string; username?: string; global_name?: string; bot?: boolean };
  attachments?: Array<{ filename?: string; url?: string }>;
  embeds?: Array<{ title?: string; description?: string }>;
};

export function renderTranscriptHtml(args: {
  ticketNumber: number;
  panelName: string;
  creatorUsername: string;
  topic?: string | null;
  messages: DiscordMessageForTranscript[];
}): string {
  const numStr = String(args.ticketNumber).padStart(4, "0");
  const sorted = [...args.messages].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  const rows = sorted
    .map((m) => {
      const author = m.author?.global_name || m.author?.username || "User";
      const badge = m.author?.bot ? `<span class="bot">APP</span>` : "";
      const ts = new Date(m.timestamp).toUTCString();
      const body = m.content ? `<div class="content">${escapeHtml(m.content).replace(/\n/g, "<br/>")}</div>` : "";
      const embeds = (m.embeds ?? [])
        .map(
          (e) =>
            `<div class="embed">${e.title ? `<div class="et">${escapeHtml(e.title)}</div>` : ""}${
              e.description ? `<div class="ed">${escapeHtml(e.description).replace(/\n/g, "<br/>")}</div>` : ""
            }</div>`
        )
        .join("");
      const files = (m.attachments ?? [])
        .map(
          (a) =>
            `<div class="att"><a href="${escapeHtml(a.url || "#")}" target="_blank" rel="noreferrer">📎 ${escapeHtml(
              a.filename || "attachment"
            )}</a></div>`
        )
        .join("");
      return `<div class="msg"><div class="meta"><strong>${escapeHtml(author)}</strong>${badge}<span>${escapeHtml(
        ts
      )}</span></div>${body}${embeds}${files}</div>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Transcript — Ticket #${numStr}</title>
<style>
  body { background:#18191c; color:#dbdee1; font-family:Inter,-apple-system,Segoe UI,sans-serif; margin:0; padding:24px; }
  .wrap { max-width:900px; margin:0 auto; background:#242429; border:1px solid #35373e; border-radius:12px; overflow:hidden; }
  .head { background:#1e1f24; padding:18px 22px; border-bottom:1px solid #35373e; }
  .head h1 { margin:0 0 6px; font-size:20px; color:#fff; }
  .head p { margin:0; font-size:13px; color:#949ba4; }
  .list { padding:16px 22px; }
  .msg { padding:10px 0; border-bottom:1px solid #2e3036; }
  .msg:last-child { border-bottom:none; }
  .meta { display:flex; align-items:center; gap:8px; margin-bottom:4px; font-size:12px; color:#949ba4; }
  .meta strong { color:#fff; font-size:14px; }
  .bot { background:#5865f2; color:#fff; font-size:10px; font-weight:700; padding:1px 5px; border-radius:4px; }
  .content { font-size:14px; line-height:1.45; }
  .embed { background:#2b2d31; border-left:3px solid #6c5ce7; padding:8px 12px; border-radius:6px; margin-top:6px; }
  .et { font-weight:700; color:#fff; margin-bottom:3px; font-size:13px; }
  .ed { font-size:12.5px; color:#b5bac1; }
  .att a { color:#00a8fc; font-size:12.5px; text-decoration:none; }
</style>
</head>
<body>
  <div class="wrap">
    <div class="head">
      <h1>KG Keys — Ticket #${numStr} Transcript</h1>
      <p>Panel: ${escapeHtml(args.panelName)} · Creator: @${escapeHtml(args.creatorUsername)}${
        args.topic ? ` · Topic: ${escapeHtml(args.topic)}` : ""
      } · Messages: ${sorted.length}</p>
    </div>
    <div class="list">${rows || "<p>No messages recorded.</p>"}</div>
  </div>
</body>
</html>`;
}

export async function fetchAllChannelMessages(
  botToken: string,
  channelId: string,
  maxMessages = 500
): Promise<DiscordMessageForTranscript[]> {
  const all: DiscordMessageForTranscript[] = [];
  let before: string | undefined;
  while (all.length < maxMessages) {
    const qs = new URLSearchParams({ limit: "100" });
    if (before) qs.set("before", before);
    const batch = await discordRest<DiscordMessageForTranscript[]>(
      botToken,
      `/channels/${channelId}/messages?${qs.toString()}`
    );
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    before = batch[batch.length - 1].id;
    if (batch.length < 100) break;
  }
  return all;
}

export async function saveBotCredentials(input: {
  applicationId: string;
  guildId: string;
  publicKey?: string;
  botToken?: string;
  supportCategoryId?: string | null;
  purchaseCategoryId?: string | null;
  logChannelId?: string | null;
  notifyChannelId?: string | null;
  staffRoleIds?: string[];
  maxOpenPerUser?: number;
  channelNameFormat?: string;
  autoDmTranscript?: boolean;
}) {
  await ensureDiscordTicketsSchema();
  const current = await getDiscordTicketConfig();
  const tokenTrim = input.botToken?.trim();
  const encToken = tokenTrim ? encrypt(tokenTrim) : current.bot_token_enc;
  const maskedToken = tokenTrim ? maskBotToken(tokenTrim) : current.bot_token_masked;

  await pool.query(
    `UPDATE discord_ticket_config
        SET application_id = $1,
            guild_id = $2,
            public_key = $3,
            bot_token_enc = $4,
            bot_token_masked = $5,
            support_category_id = $6,
            purchase_category_id = $7,
            log_channel_id = $8,
            notify_channel_id = $9,
            staff_role_ids = $10::jsonb,
            max_open_per_user = $11,
            channel_name_format = $12,
            auto_dm_transcript = $13,
            updated_at = now()
      WHERE id = 1`,
    [
      input.applicationId.trim(),
      input.guildId.trim(),
      (input.publicKey ?? current.public_key).trim(),
      encToken,
      maskedToken,
      input.supportCategoryId ?? current.support_category_id,
      input.purchaseCategoryId ?? current.purchase_category_id,
      input.logChannelId ?? current.log_channel_id,
      input.notifyChannelId ?? current.notify_channel_id,
      JSON.stringify(input.staffRoleIds ?? current.staff_role_ids ?? []),
      input.maxOpenPerUser ?? current.max_open_per_user,
      (input.channelNameFormat ?? current.channel_name_format).trim() || "{prefix}-{number}-{username}",
      input.autoDmTranscript ?? current.auto_dm_transcript,
    ]
  );
  invalidateDiscordBotCache();
}
