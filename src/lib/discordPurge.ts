import { randomBytes, timingSafeEqual } from "node:crypto";
import { pool } from "./db";
import { discordRest, getDiscordTicketConfigFast } from "./discordBot";
import { FIXED_DISCORD_AVATAR_PATH, hexToDiscordColor, resolveDiscordImageUrl } from "./discordPoster";

export type PurgeMode = "clone" | "bulk";

export type DiscordPurgeRule = {
  id: string;
  channel_id: string;
  channel_name: string;
  mode: PurgeMode;
  interval_minutes: number;
  title: string;
  description: string;
  accent_color: string;
  thumbnail_url: string | null;
  enabled: boolean;
  last_purged_at: string | null;
  next_purge_at: string | null;
  last_deleted_count: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

let purgeSchemaPromise: Promise<void> | null = null;

export function ensureDiscordPurgeSchema() {
  if (!purgeSchemaPromise) {
    purgeSchemaPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS discord_purge_settings (
          id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
          cron_secret text NOT NULL,
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS discord_purge_rules (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          channel_id text NOT NULL,
          channel_name text NOT NULL DEFAULT '',
          mode text NOT NULL DEFAULT 'clone' CHECK (mode IN ('clone', 'bulk')),
          interval_minutes int NOT NULL DEFAULT 60 CHECK (interval_minutes >= 5 AND interval_minutes <= 10080),
          title text NOT NULL DEFAULT 'Automatic Purge',
          description text NOT NULL DEFAULT 'Kami Games Keys cleans chatting channels every hour to maintain a clean environment.',
          accent_color text NOT NULL DEFAULT '#E50914',
          thumbnail_url text,
          enabled boolean NOT NULL DEFAULT true,
          last_purged_at timestamptz,
          next_purge_at timestamptz,
          last_deleted_count int NOT NULL DEFAULT 0,
          last_error text,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await pool.query(
        `CREATE INDEX IF NOT EXISTS discord_purge_rules_due_idx ON discord_purge_rules (enabled, next_purge_at)`
      );
      const initialSecret = `kg_purge_${randomBytes(18).toString("base64url")}`;
      await pool.query(
        `INSERT INTO discord_purge_settings (id, cron_secret) VALUES (1, $1) ON CONFLICT (id) DO NOTHING`,
        [initialSecret]
      );
    })().catch((err) => {
      purgeSchemaPromise = null;
      throw err;
    });
  }
  return purgeSchemaPromise;
}

export async function getOrCreatePurgeCronSecret(): Promise<string> {
  await ensureDiscordPurgeSchema();
  const { rows } = await pool.query(`SELECT cron_secret FROM discord_purge_settings WHERE id = 1`);
  if (rows[0]?.cron_secret) return String(rows[0].cron_secret);
  const fresh = `kg_purge_${randomBytes(18).toString("base64url")}`;
  await pool.query(
    `INSERT INTO discord_purge_settings (id, cron_secret) VALUES (1, $1)
     ON CONFLICT (id) DO UPDATE SET cron_secret = EXCLUDED.cron_secret, updated_at = now()`,
    [fresh]
  );
  return fresh;
}

export async function rotatePurgeCronSecret(): Promise<string> {
  await ensureDiscordPurgeSchema();
  const fresh = `kg_purge_${randomBytes(18).toString("base64url")}`;
  await pool.query(
    `INSERT INTO discord_purge_settings (id, cron_secret, updated_at) VALUES (1, $1, now())
     ON CONFLICT (id) DO UPDATE SET cron_secret = EXCLUDED.cron_secret, updated_at = now()`,
    [fresh]
  );
  return fresh;
}

export function verifyConstantTimeSecret(candidate: string | null | undefined, expected: string): boolean {
  if (!candidate || !expected) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Builds the Discord Automatic Purge embed matching the branded Apexchange/KG Keys layout
 * with live Discord relative timestamps (<t:...:R>) for Next Nuke & Last Nuked.
 */
export function buildAutoPurgeEmbedPayload(args: {
  title: string;
  description: string;
  accentColor: string;
  thumbnailUrl?: string | null;
  intervalMinutes: number;
  purgedAt?: Date;
  baseOrigin: string;
}) {
  const purgedAt = args.purgedAt ?? new Date();
  const lastUnix = Math.floor(purgedAt.getTime() / 1000);
  const nextUnix = lastUnix + Math.max(5, args.intervalMinutes) * 60;
  const cleanTitle = (args.title || "Automatic Purge").trim().slice(0, 256);
  const cleanDesc =
    (args.description || "").trim() ||
    "Kami Games Keys cleans chatting channels every hour to maintain a clean environment.";

  const thumb = resolveDiscordImageUrl(
    args.thumbnailUrl?.trim() || FIXED_DISCORD_AVATAR_PATH,
    args.baseOrigin
  );

  const description = [
    cleanDesc,
    "",
    "**Nuke Information**",
    `▸ **Next Nuke:** <t:${nextUnix}:R>`,
    `▸ **Last Nuked:** <t:${lastUnix}:R>`,
  ].join("\n");

  return {
    embeds: [
      {
        title: cleanTitle,
        description: description.slice(0, 4096),
        color: hexToDiscordColor(args.accentColor || "#E50914"),
        ...(thumb ? { thumbnail: { url: thumb } } : {}),
        timestamp: purgedAt.toISOString(),
      },
    ],
  };
}

type DiscordChannelMeta = {
  id: string;
  guild_id?: string;
  name?: string;
  type?: number;
  topic?: string | null;
  parent_id?: string | null;
  position?: number;
  nsfw?: boolean;
  rate_limit_per_user?: number;
  permission_overwrites?: unknown[];
};

export async function executeChannelPurge(
  rule: DiscordPurgeRule,
  options: { baseOrigin: string; rest?: typeof discordRest }
): Promise<{
  ok: boolean;
  channelId: string;
  channelName: string;
  deletedCount: number;
  error?: string;
}> {
  const rest = options.rest ?? discordRest;
  const cfg = await getDiscordTicketConfigFast();
  const botToken = cfg.resolvedBotToken;
  if (!botToken) {
    const errMsg = "Discord Bot Token is not configured in Discord Tickets.";
    await pool
      .query(`UPDATE discord_purge_rules SET last_error = $2, updated_at = now() WHERE id = $1`, [rule.id, errMsg])
      .catch(() => null);
    return { ok: false, channelId: rule.channel_id, channelName: rule.channel_name, deletedCount: 0, error: errMsg };
  }

  let targetChannelId = rule.channel_id;
  let targetChannelName = rule.channel_name;
  let deletedCount = 0;

  try {
    if (rule.mode === "clone") {
      const ch = await rest<DiscordChannelMeta>(botToken, `/channels/${targetChannelId}`);
      const guildId = ch.guild_id || cfg.guild_id;
      if (!guildId) throw new Error("Channel is missing guild_id; check Guild ID in Discord Tickets.");

      const created = await rest<DiscordChannelMeta>(botToken, `/guilds/${guildId}/channels`, {
        method: "POST",
        body: {
          name: ch.name || targetChannelName || "chat",
          type: typeof ch.type === "number" ? ch.type : 0,
          topic: ch.topic ?? undefined,
          parent_id: ch.parent_id ?? undefined,
          position: typeof ch.position === "number" ? ch.position : undefined,
          nsfw: Boolean(ch.nsfw),
          rate_limit_per_user: typeof ch.rate_limit_per_user === "number" ? ch.rate_limit_per_user : undefined,
          permission_overwrites: Array.isArray(ch.permission_overwrites) ? ch.permission_overwrites : undefined,
        },
      });

      await rest(botToken, `/channels/${targetChannelId}`, {
        method: "DELETE",
      });

      targetChannelId = created.id;
      targetChannelName = created.name ? `#${created.name}` : targetChannelName;
      deletedCount = -1; // -1 indicates full channel nuke/recreate
    } else {
      // Bulk delete recent messages (<14 days old, Discord API limit)
      const fourteenDaysAgoMs = Date.now() - (14 * 24 * 60 * 60 - 120) * 1000;
      let rounds = 0;
      while (rounds < 5) {
        rounds++;
        const msgs = await rest<Array<{ id: string; timestamp: string }>>(
          botToken,
          `/channels/${targetChannelId}/messages?limit=100`
        );
        if (!Array.isArray(msgs) || msgs.length === 0) break;

        const eligible = msgs
          .filter((m) => {
            const ts = Date.parse(m.timestamp);
            return Number.isFinite(ts) && ts > fourteenDaysAgoMs;
          })
          .map((m) => m.id);

        if (eligible.length === 0) break;

        if (eligible.length === 1) {
          await rest(botToken, `/channels/${targetChannelId}/messages/${eligible[0]}`, {
            method: "DELETE",
          });
          deletedCount += 1;
        } else {
          await rest(botToken, `/channels/${targetChannelId}/messages/bulk-delete`, {
            method: "POST",
            body: { messages: eligible.slice(0, 100) },
          });
          deletedCount += eligible.slice(0, 100).length;
        }

        if (msgs.length < 100 || eligible.length < msgs.length) break;
      }
    }

    const now = new Date();
    const embedPayload = buildAutoPurgeEmbedPayload({
      title: rule.title,
      description: rule.description,
      accentColor: rule.accent_color,
      thumbnailUrl: rule.thumbnail_url,
      intervalMinutes: rule.interval_minutes,
      purgedAt: now,
      baseOrigin: options.baseOrigin,
    });

    await rest(botToken, `/channels/${targetChannelId}/messages`, {
      method: "POST",
      body: embedPayload,
    });

    await pool.query(
      `UPDATE discord_purge_rules
          SET channel_id = $2,
              channel_name = COALESCE(NULLIF($3, ''), channel_name),
              last_purged_at = $4,
              next_purge_at = $4 + make_interval(mins => interval_minutes),
              last_deleted_count = $5,
              last_error = NULL,
              updated_at = now()
        WHERE id = $1`,
      [rule.id, targetChannelId, targetChannelName, now.toISOString(), deletedCount]
    );

    return { ok: true, channelId: targetChannelId, channelName: targetChannelName, deletedCount };
  } catch (err) {
    const msg = (err as Error)?.message || "Channel purge failed";
    await pool
      .query(
        `UPDATE discord_purge_rules
            SET last_error = $2,
                next_purge_at = CASE WHEN next_purge_at IS NULL OR next_purge_at <= now() THEN now() + interval '5 minutes' ELSE next_purge_at END,
                updated_at = now()
          WHERE id = $1`,
        [rule.id, msg.slice(0, 400)]
      )
      .catch(() => null);
    return { ok: false, channelId: targetChannelId, channelName: targetChannelName, deletedCount, error: msg };
  }
}

export async function runDueChannelPurges(options: { baseOrigin: string }) {
  await ensureDiscordPurgeSchema();
  const { rows } = await pool.query<DiscordPurgeRule>(
    `SELECT * FROM discord_purge_rules
      WHERE enabled = true AND (next_purge_at IS NULL OR next_purge_at <= now())
      ORDER BY COALESCE(next_purge_at, created_at) ASC
      LIMIT 15`
  );

  const results = [];
  for (const rule of rows) {
    const res = await executeChannelPurge(rule, { baseOrigin: options.baseOrigin });
    results.push({ id: rule.id, ...res });
  }
  return {
    checked: rows.length,
    purged: results.filter((r) => r.ok).length,
    results,
  };
}
