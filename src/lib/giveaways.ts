import { randomInt } from "node:crypto";
import { pool } from "./db";
import { formatKeyCode, randomFrom, SAFE_ALPHABET } from "./crypto";
import { discordRest, getDiscordTicketConfigFast } from "./discordBot";
import { hexToDiscordColor, resolveDiscordImageUrl } from "./discordPoster";

export type GiveawayRow = {
  id: string;
  title: string;
  description: string;
  prize_type: "product" | "custom";
  product_id: string | null;
  product_name?: string | null;
  custom_prize: string | null;
  winner_count: number;
  target_mode: "both" | "discord" | "website";
  accent_color: string;
  banner_url: string | null;
  require_discord_member: boolean;
  required_role_id: string | null;
  bonus_role_id: string | null;
  bonus_multiplier: number;
  min_redeems: number;
  auto_deliver_keys: boolean;
  discord_channel_id: string | null;
  discord_message_id: string | null;
  status: "active" | "ended" | "cancelled";
  ends_at: string;
  ended_at: string | null;
  created_at: string;
};

export type GiveawayEntryRow = {
  id: string;
  giveaway_id: string;
  user_id: string | null;
  discord_id: string | null;
  display_name: string;
  contact_telegram?: string | null;
  contact_discord?: string | null;
  source: "website" | "discord";
  weight: number;
  created_at: string;
};

export function normalizeContactHandle(raw: string | null | undefined, platform: "telegram" | "discord"): string | null {
  let s = (raw ?? "").trim();
  if (!s) return null;
  if (platform === "telegram") {
    s = s.replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me)\//i, "").replace(/^@+/, "").trim();
    if (!s) return null;
    return `@${s.slice(0, 60)}`;
  }
  return s.replace(/^@+/, "").slice(0, 64) || null;
}

let giveawaySchemaPromise: Promise<void> | null = null;

export function ensureGiveawaysSchema() {
  if (!giveawaySchemaPromise) {
    giveawaySchemaPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS giveaways (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          title text NOT NULL,
          description text NOT NULL DEFAULT '',
          prize_type text NOT NULL DEFAULT 'product' CHECK (prize_type IN ('product', 'custom')),
          product_id uuid REFERENCES products(id) ON DELETE SET NULL,
          custom_prize text,
          winner_count integer NOT NULL DEFAULT 1 CHECK (winner_count >= 1 AND winner_count <= 25),
          target_mode text NOT NULL DEFAULT 'both' CHECK (target_mode IN ('both', 'discord', 'website')),
          accent_color text NOT NULL DEFAULT '#38e58c',
          banner_url text,
          require_discord_member boolean NOT NULL DEFAULT false,
          required_role_id text,
          bonus_role_id text,
          bonus_multiplier integer NOT NULL DEFAULT 2 CHECK (bonus_multiplier >= 1 AND bonus_multiplier <= 10),
          min_redeems integer NOT NULL DEFAULT 0,
          auto_deliver_keys boolean NOT NULL DEFAULT true,
          discord_channel_id text,
          discord_message_id text,
          status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'cancelled')),
          ends_at timestamptz NOT NULL,
          ended_at timestamptz,
          created_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS giveaway_entries (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          giveaway_id uuid NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
          user_id uuid REFERENCES users(id) ON DELETE SET NULL,
          discord_id text,
          display_name text NOT NULL,
          contact_telegram text,
          contact_discord text,
          source text NOT NULL DEFAULT 'website' CHECK (source IN ('website', 'discord')),
          weight integer NOT NULL DEFAULT 1 CHECK (weight >= 1 AND weight <= 10),
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await pool.query(`ALTER TABLE giveaway_entries ADD COLUMN IF NOT EXISTS contact_telegram text`);
      await pool.query(`ALTER TABLE giveaway_entries ADD COLUMN IF NOT EXISTS contact_discord text`);
      await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS giveaway_entries_gw_user_uniq
          ON giveaway_entries (giveaway_id, user_id) WHERE user_id IS NOT NULL
      `);
      await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS giveaway_entries_gw_discord_uniq
          ON giveaway_entries (giveaway_id, discord_id) WHERE discord_id IS NOT NULL
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS giveaway_winners (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          giveaway_id uuid NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
          entry_id uuid REFERENCES giveaway_entries(id) ON DELETE SET NULL,
          user_id uuid REFERENCES users(id) ON DELETE SET NULL,
          discord_id text,
          display_name text NOT NULL,
          contact_telegram text,
          contact_discord text,
          won_key_code text,
          dm_delivered boolean NOT NULL DEFAULT false,
          rerolled boolean NOT NULL DEFAULT false,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await pool.query(`ALTER TABLE giveaway_winners ADD COLUMN IF NOT EXISTS contact_telegram text`);
      await pool.query(`ALTER TABLE giveaway_winners ADD COLUMN IF NOT EXISTS contact_discord text`);
    })().catch((err) => {
      giveawaySchemaPromise = null;
      throw err;
    });
  }
  return giveawaySchemaPromise;
}

/** Cryptographically unbiased weighted winner selection without replacement. */
export function pickWeightedWinners<T extends { id: string; weight: number }>(
  entries: T[],
  count: number,
  excludeIds: Set<string> = new Set()
): T[] {
  const remaining = entries.filter((e) => !excludeIds.has(e.id) && e.weight > 0);
  const picked: T[] = [];
  const target = Math.max(0, Math.min(count, remaining.length));

  while (picked.length < target && remaining.length > 0) {
    const totalWeight = remaining.reduce((sum, e) => sum + Math.max(1, e.weight), 0);
    let roll = randomInt(totalWeight);
    let chosenIdx = remaining.length - 1;
    for (let i = 0; i < remaining.length; i++) {
      roll -= Math.max(1, remaining[i].weight);
      if (roll < 0) {
        chosenIdx = i;
        break;
      }
    }
    const [chosen] = remaining.splice(chosenIdx, 1);
    picked.push(chosen);
  }
  return picked;
}

export function getPrizeLabel(gw: Pick<GiveawayRow, "prize_type" | "product_name" | "custom_prize" | "winner_count">): string {
  const base =
    gw.prize_type === "product"
      ? gw.product_name || "KG Product Key"
      : gw.custom_prize || "Special Prize";
  return base;
}

export function buildDiscordGiveawayPayload(args: {
  giveaway: GiveawayRow;
  entryCount: number;
  origin: string;
  winners?: Array<{ discord_id: string | null; display_name: string }>;
}) {
  const { giveaway: gw, entryCount, origin } = args;
  const baseOrigin = origin.replace(/\/$/, "");
  const banner = resolveDiscordImageUrl(gw.banner_url, baseOrigin);
  const prizeName = getPrizeLabel(gw);
  const endsUnix = Math.floor(new Date(gw.ends_at).getTime() / 1000);
  const isEnded = gw.status !== "active";

  const reqParts: string[] = [];
  if (gw.require_discord_member) reqParts.push("Server Member");
  if (gw.required_role_id) reqParts.push(`<@&${gw.required_role_id}> role`);
  if (gw.min_redeems > 0) reqParts.push(`${gw.min_redeems}+ Redeemed Keys`);
  if (gw.bonus_role_id && gw.bonus_multiplier > 1) {
    reqParts.push(`<@&${gw.bonus_role_id}> (${gw.bonus_multiplier}× bonus)`);
  }

  const fields: Array<{ name: string; value: string; inline?: boolean }> = [
    { name: "🎁 Prize", value: prizeName, inline: true },
    { name: "🏆 Winners", value: `${gw.winner_count}`, inline: true },
    {
      name: isEnded ? "⏱️ Ended" : "⏱️ Ends",
      value: `<t:${endsUnix}:R> (<t:${endsUnix}:t>)`,
      inline: true,
    },
  ];

  if (reqParts.length > 0) {
    fields.push({ name: "🛡️ Requirements & Perks", value: reqParts.join(" · "), inline: false });
  }

  if (isEnded && args.winners) {
    const winText =
      args.winners.length > 0
        ? args.winners
            .map((w) => (w.discord_id ? `<@${w.discord_id}>` : `**${w.display_name}**`))
            .join(", ")
        : "No eligible entrants";
    fields.push({ name: "🎉 Selected Winners", value: winText.slice(0, 1024), inline: false });
  }

  const actionComponents: unknown[] = [
    {
      type: 2,
      style: isEnded ? 2 : 1,
      custom_id: `kg_gw:enter:${gw.id}`,
      label: isEnded
        ? `${gw.status === "cancelled" ? "Cancelled" : "Giveaway Ended"} (${entryCount})`
        : `Enter Giveaway (${entryCount})`,
      emoji: { name: "🎉" },
      disabled: isEnded,
    },
  ];

  if (gw.target_mode !== "discord") {
    actionComponents.push({
      type: 2,
      style: 5,
      label: "View on Site",
      emoji: { name: "🌐" },
      url: `${baseOrigin}/dashboard/giveaways`,
    });
  }

  return {
    embeds: [
      {
        title: `${isEnded ? "🏆" : "🎉"} ${gw.title}`.slice(0, 256),
        description:
          gw.description?.trim() ||
          (isEnded
            ? "This giveaway has ended. Thank you to everyone who entered!"
            : "Click **Enter Giveaway** below for your chance to win! Prizes are delivered automatically when the timer ends."),
        color: hexToDiscordColor(isEnded ? "#facc15" : gw.accent_color || "#38e58c"),
        fields,
        ...(banner ? { image: { url: banner } } : {}),
        footer: { text: `KG Keys Giveaways · ${entryCount} total entries` },
        timestamp: new Date().toISOString(),
      },
    ],
    components: [{ type: 1, components: actionComponents }],
  };
}

async function generatePrizeKeys(productId: string, quantity: number, createdBy?: string | null): Promise<string[]> {
  if (quantity <= 0) return [];
  const made: string[] = [];
  for (let round = 0; round < 6 && made.length < quantity; round++) {
    const need = quantity - made.length;
    const candidates = new Set<string>();
    while (candidates.size < need) {
      candidates.add(randomFrom(SAFE_ALPHABET, 16));
    }
    const { rows } = await pool.query(
      `INSERT INTO redeem_keys (code, product_id, status, max_redemptions, created_by)
       SELECT c, $2, 'active', 1, $3 FROM unnest($1::text[]) c
       ON CONFLICT (code) DO NOTHING
       RETURNING code`,
      [[...candidates], productId, createdBy || null]
    );
    for (const r of rows) {
      made.push(formatKeyCode(r.code as string));
    }
  }
  return made;
}

async function deliverWinnerNotificationsAndDms(args: {
  giveaway: GiveawayRow;
  winners: Array<{
    id: string;
    user_id: string | null;
    discord_id: string | null;
    display_name: string;
    won_key_code: string | null;
  }>;
  origin: string;
  botToken: string | null;
}) {
  const { giveaway: gw, winners, origin, botToken } = args;
  const baseOrigin = origin.replace(/\/$/, "");
  const prizeLabel = getPrizeLabel(gw);

  for (const w of winners) {
    if (w.user_id) {
      const body = w.won_key_code
        ? `You won ${prizeLabel} in "${gw.title}"! Your key: ${w.won_key_code}`
        : `You won ${prizeLabel} in "${gw.title}"! Check Giveaways in your dashboard.`;
      await pool
        .query(`INSERT INTO notifications (audience, user_id, title, body) VALUES ('customer', $1, $2, $3)`, [
          w.user_id,
          `🎉 Giveaway Winner: ${gw.title}`,
          body,
        ])
        .catch(() => null);
    }

    if (w.discord_id && botToken) {
      try {
        const dm = await discordRest<{ id: string }>(botToken, `/users/@me/channels`, {
          method: "POST",
          body: { recipient_id: w.discord_id },
        });
        const desc = w.won_key_code
          ? `You won **${prizeLabel}** in **${gw.title}**!\n\n**Your Redeem Key:**\n\`\`\`\n${w.won_key_code}\n\`\`\`Click below to redeem your key directly into your KG Inventory.`
          : `You won **${prizeLabel}** in **${gw.title}**! Contact support or open a ticket if staff need your delivery details.`;

        await discordRest(botToken, `/channels/${dm.id}/messages`, {
          method: "POST",
          body: {
            embeds: [
              {
                title: "🎉 Congratulations! You Won a KG Keys Giveaway!",
                description: desc,
                color: 0x38e58c,
                timestamp: new Date().toISOString(),
              },
            ],
            components: [
              {
                type: 1,
                components: [
                  {
                    type: 2,
                    style: 5,
                    label: w.won_key_code ? "Redeem Key on KG Keys" : "Open KG Keys",
                    emoji: { name: "🎁" },
                    url: w.won_key_code
                      ? `${baseOrigin}/dashboard?redeemKey=${encodeURIComponent(w.won_key_code)}`
                      : `${baseOrigin}/dashboard/giveaways`,
                  },
                ],
              },
            ],
          },
        });
        await pool.query(`UPDATE giveaway_winners SET dm_delivered = true WHERE id = $1`, [w.id]).catch(() => null);
      } catch {
        // Winner has DMs closed; key still remains visible on /dashboard/giveaways
      }
    }
  }
}

export async function updateDiscordGiveawayMessage(giveawayId: string, origin: string) {
  const [{ rows: gwRows }, { rows: cntRows }, { rows: winRows }, cfg] = await Promise.all([
    pool.query(
      `SELECT g.*, p.name AS product_name
         FROM giveaways g
         LEFT JOIN products p ON p.id = g.product_id
        WHERE g.id = $1 LIMIT 1`,
      [giveawayId]
    ),
    pool.query(`SELECT count(*)::int AS c FROM giveaway_entries WHERE giveaway_id = $1`, [giveawayId]),
    pool.query(
      `SELECT discord_id, display_name FROM giveaway_winners WHERE giveaway_id = $1 AND rerolled = false ORDER BY created_at ASC`,
      [giveawayId]
    ),
    getDiscordTicketConfigFast(),
  ]);

  const gw = gwRows[0] as GiveawayRow | undefined;
  if (!gw || !gw.discord_channel_id || !gw.discord_message_id || !cfg.resolvedBotToken) return;

  const payload = buildDiscordGiveawayPayload({
    giveaway: gw,
    entryCount: cntRows[0]?.c ?? 0,
    origin,
    winners: winRows,
  });

  await discordRest(
    cfg.resolvedBotToken,
    `/channels/${gw.discord_channel_id}/messages/${gw.discord_message_id}`,
    { method: "PATCH", body: payload }
  ).catch(() => null);
}

/** Atomically ends a giveaway, picks fair weighted winners, generates prize keys, and notifies everyone. */
export async function finalizeGiveaway(giveawayId: string, origin = "https://kg-redeem.vercel.app") {
  await ensureGiveawaysSchema();
  const { rows: locked } = await pool.query(
    `UPDATE giveaways
        SET status = 'ended', ended_at = now()
      WHERE id = $1 AND status = 'active'
  RETURNING *`,
    [giveawayId]
  );
  if (!locked[0]) return null;

  const { rows: gwFull } = await pool.query(
    `SELECT g.*, p.name AS product_name
       FROM giveaways g
       LEFT JOIN products p ON p.id = g.product_id
      WHERE g.id = $1 LIMIT 1`,
    [giveawayId]
  );
  const gw = gwFull[0] as GiveawayRow;

  const { rows: entries } = await pool.query(
    `SELECT * FROM giveaway_entries WHERE giveaway_id = $1 ORDER BY created_at ASC`,
    [giveawayId]
  );
  const picked = pickWeightedWinners(entries as GiveawayEntryRow[], gw.winner_count);

  const keyCodes =
    gw.prize_type === "product" && gw.product_id && gw.auto_deliver_keys && picked.length > 0
      ? await generatePrizeKeys(gw.product_id, picked.length, null)
      : [];

  const insertedWinners: Array<{
    id: string;
    user_id: string | null;
    discord_id: string | null;
    display_name: string;
    won_key_code: string | null;
  }> = [];

  for (let i = 0; i < picked.length; i++) {
    const e = picked[i];
    const keyCode = keyCodes[i] ?? null;
    const {
      rows: [wRow],
    } = await pool.query(
      `INSERT INTO giveaway_winners (giveaway_id, entry_id, user_id, discord_id, display_name, contact_telegram, contact_discord, won_key_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, user_id, discord_id, display_name, contact_telegram, contact_discord, won_key_code`,
      [
        gw.id,
        e.id,
        e.user_id,
        e.discord_id,
        e.display_name,
        e.contact_telegram ?? null,
        e.contact_discord ?? null,
        keyCode,
      ]
    );
    insertedWinners.push(wRow);
  }

  const cfg = await getDiscordTicketConfigFast();
  await deliverWinnerNotificationsAndDms({
    giveaway: gw,
    winners: insertedWinners,
    origin,
    botToken: cfg.resolvedBotToken,
  });

  if (gw.discord_channel_id && cfg.resolvedBotToken) {
    await updateDiscordGiveawayMessage(gw.id, origin);
    const mentions = insertedWinners
      .map((w) => (w.discord_id ? `<@${w.discord_id}>` : `**${w.display_name}**`))
      .join(", ");
    await discordRest(cfg.resolvedBotToken, `/channels/${gw.discord_channel_id}/messages`, {
      method: "POST",
      body: {
        content:
          insertedWinners.length > 0
            ? `🎉 Congratulations ${mentions}! You won **${getPrizeLabel(gw)}** in **${gw.title}**!`
            : `Giveaway **${gw.title}** ended with no eligible entries.`,
      },
    }).catch(() => null);
  }

  return { giveaway: gw, winners: insertedWinners };
}

export async function finalizeExpiredGiveaways(origin = "https://kg-redeem.vercel.app") {
  await ensureGiveawaysSchema();
  const { rows } = await pool.query(
    `SELECT id FROM giveaways WHERE status = 'active' AND ends_at <= now() ORDER BY ends_at ASC LIMIT 10`
  );
  for (const r of rows) {
    await finalizeGiveaway(r.id as string, origin).catch(() => null);
  }
}

export async function rerollGiveawayWinner(
  giveawayId: string,
  replaceWinnerId: string | null,
  origin = "https://kg-redeem.vercel.app"
) {
  await ensureGiveawaysSchema();
  const [{ rows: gwRows }, { rows: entries }, { rows: currentWinners }] = await Promise.all([
    pool.query(
      `SELECT g.*, p.name AS product_name
         FROM giveaways g
         LEFT JOIN products p ON p.id = g.product_id
        WHERE g.id = $1 LIMIT 1`,
      [giveawayId]
    ),
    pool.query(`SELECT * FROM giveaway_entries WHERE giveaway_id = $1`, [giveawayId]),
    pool.query(`SELECT * FROM giveaway_winners WHERE giveaway_id = $1`, [giveawayId]),
  ]);

  const gw = gwRows[0] as GiveawayRow | undefined;
  if (!gw) throw new Error("Giveaway not found.");
  if (gw.status !== "ended") throw new Error("End the giveaway before rerolling a winner.");

  const excludeEntryIds = new Set<string>();
  for (const w of currentWinners) {
    if (w.entry_id) excludeEntryIds.add(w.entry_id as string);
  }

  const [newPick] = pickWeightedWinners(entries as GiveawayEntryRow[], 1, excludeEntryIds);
  if (!newPick) {
    throw new Error("No remaining eligible entrants left to reroll.");
  }

  if (replaceWinnerId) {
    await pool.query(`UPDATE giveaway_winners SET rerolled = true WHERE id = $1 AND giveaway_id = $2`, [
      replaceWinnerId,
      giveawayId,
    ]);
  } else if (currentWinners[0]) {
    await pool.query(`UPDATE giveaway_winners SET rerolled = true WHERE id = $1`, [currentWinners[0].id]);
  }

  const keyCodes =
    gw.prize_type === "product" && gw.product_id && gw.auto_deliver_keys
      ? await generatePrizeKeys(gw.product_id, 1, null)
      : [];

  const {
    rows: [newWinner],
  } = await pool.query(
    `INSERT INTO giveaway_winners (giveaway_id, entry_id, user_id, discord_id, display_name, contact_telegram, contact_discord, won_key_code)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, user_id, discord_id, display_name, contact_telegram, contact_discord, won_key_code`,
    [
      gw.id,
      newPick.id,
      newPick.user_id,
      newPick.discord_id,
      newPick.display_name,
      newPick.contact_telegram ?? null,
      newPick.contact_discord ?? null,
      keyCodes[0] ?? null,
    ]
  );

  const cfg = await getDiscordTicketConfigFast();
  await deliverWinnerNotificationsAndDms({
    giveaway: gw,
    winners: [newWinner],
    origin,
    botToken: cfg.resolvedBotToken,
  });

  if (gw.discord_channel_id && cfg.resolvedBotToken) {
    await updateDiscordGiveawayMessage(gw.id, origin);
    const mention = newWinner.discord_id ? `<@${newWinner.discord_id}>` : `**${newWinner.display_name}**`;
    await discordRest(cfg.resolvedBotToken, `/channels/${gw.discord_channel_id}/messages`, {
      method: "POST",
      body: {
        content: `🔁 **Reroll Winner!** Congratulations ${mention} — you won **${getPrizeLabel(gw)}** in **${gw.title}**!`,
      },
    }).catch(() => null);
  }

  return newWinner;
}
