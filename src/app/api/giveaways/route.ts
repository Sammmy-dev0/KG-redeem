import { after, NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser, sameOrigin } from "@/lib/auth";
import { getRequestOrigin } from "@/lib/discord";
import { discordRest, getDiscordTicketConfigFast } from "@/lib/discordBot";
import {
  ensureGiveawaysSchema,
  finalizeExpiredGiveaways,
  type GiveawayRow,
  updateDiscordGiveawayMessage,
} from "@/lib/giveaways";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const origin = getRequestOrigin(req);
  await ensureGiveawaysSchema();
  await finalizeExpiredGiveaways(origin);

  const [{ rows: userInfo }, { rows: giveaways }, { rows: myWins }] = await Promise.all([
    pool.query(
      `SELECT u.discord_id, u.username,
              (SELECT count(*)::int FROM redemptions r WHERE r.user_id = u.id) AS redeem_count
         FROM users u
        WHERE u.id = $1 LIMIT 1`,
      [user.id]
    ),
    pool.query(
      `SELECT g.*, p.name AS product_name, p.logo_url AS product_logo,
              (SELECT count(*)::int FROM giveaway_entries e WHERE e.giveaway_id = g.id) AS entry_count,
              (SELECT COALESCE(sum(e.weight), 0)::int FROM giveaway_entries e WHERE e.giveaway_id = g.id) AS total_weight,
              (SELECT e.weight FROM giveaway_entries e
                WHERE e.giveaway_id = g.id
                  AND (e.user_id = $1 OR ($2::text IS NOT NULL AND e.discord_id = $2))
                LIMIT 1) AS my_weight,
              COALESCE(
                (SELECT json_agg(json_build_object('display_name', w.display_name) ORDER BY w.created_at ASC)
                   FROM giveaway_winners w
                  WHERE w.giveaway_id = g.id AND w.rerolled = false),
                '[]'::json
              ) AS winners
         FROM giveaways g
         LEFT JOIN products p ON p.id = g.product_id
        WHERE g.status <> 'cancelled'
        ORDER BY (g.status = 'active') DESC, g.ends_at ASC, g.created_at DESC
        LIMIT 30`,
      [user.id, null]
    ),
    pool.query(
      `SELECT w.id, w.giveaway_id, w.won_key_code, w.created_at,
              g.title, g.prize_type, g.custom_prize, p.name AS product_name,
              EXISTS (
                SELECT 1 FROM redeem_keys rk
                 WHERE rk.code = REPLACE(COALESCE(w.won_key_code, ''), '-', '')
                   AND rk.redeemed_count >= rk.max_redemptions
              ) AS already_redeemed
         FROM giveaway_winners w
         JOIN giveaways g ON g.id = w.giveaway_id
         LEFT JOIN products p ON p.id = g.product_id
        WHERE w.rerolled = false
          AND (w.user_id = $1 OR ($2::text IS NOT NULL AND w.discord_id = $2))
        ORDER BY w.created_at DESC
        LIMIT 20`,
      [user.id, null]
    ),
  ]);

  const uRow = userInfo[0] as { discord_id: string | null; username: string; redeem_count: number } | undefined;

  // If user has discord_id, include Discord-sourced entries/wins seamlessly too
  if (uRow?.discord_id) {
    const [{ rows: gwWithDiscord }, { rows: winsWithDiscord }] = await Promise.all([
      pool.query(
        `SELECT g.*, p.name AS product_name, p.logo_url AS product_logo,
                (SELECT count(*)::int FROM giveaway_entries e WHERE e.giveaway_id = g.id) AS entry_count,
                (SELECT COALESCE(sum(e.weight), 0)::int FROM giveaway_entries e WHERE e.giveaway_id = g.id) AS total_weight,
                (SELECT e.weight FROM giveaway_entries e
                  WHERE e.giveaway_id = g.id
                    AND (e.user_id = $1 OR e.discord_id = $2)
                  LIMIT 1) AS my_weight,
                COALESCE(
                  (SELECT json_agg(json_build_object('display_name', w.display_name) ORDER BY w.created_at ASC)
                     FROM giveaway_winners w
                    WHERE w.giveaway_id = g.id AND w.rerolled = false),
                  '[]'::json
                ) AS winners
           FROM giveaways g
           LEFT JOIN products p ON p.id = g.product_id
          WHERE g.status <> 'cancelled'
          ORDER BY (g.status = 'active') DESC, g.ends_at ASC, g.created_at DESC
          LIMIT 30`,
        [user.id, uRow.discord_id]
      ),
      pool.query(
        `SELECT w.id, w.giveaway_id, w.won_key_code, w.created_at,
                g.title, g.prize_type, g.custom_prize, p.name AS product_name,
                EXISTS (
                  SELECT 1 FROM redeem_keys rk
                   WHERE rk.code = REPLACE(COALESCE(w.won_key_code, ''), '-', '')
                     AND rk.redeemed_count >= rk.max_redemptions
                ) AS already_redeemed
           FROM giveaway_winners w
           JOIN giveaways g ON g.id = w.giveaway_id
           LEFT JOIN products p ON p.id = g.product_id
          WHERE w.rerolled = false
            AND (w.user_id = $1 OR w.discord_id = $2)
          ORDER BY w.created_at DESC
          LIMIT 20`,
        [user.id, uRow.discord_id]
      ),
    ]);

    return NextResponse.json(
      {
        giveaways: gwWithDiscord,
        myWins: winsWithDiscord,
        profile: {
          hasDiscord: true,
          redeemCount: uRow.redeem_count,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      giveaways,
      myWins,
      profile: {
        hasDiscord: false,
        redeemCount: uRow?.redeem_count ?? 0,
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = z
    .object({
      action: z.enum(["enter", "leave"]),
      giveawayId: z.string().uuid(),
    })
    .safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid giveaway request." }, { status: 400 });
  }

  const origin = getRequestOrigin(req);
  await ensureGiveawaysSchema();
  await finalizeExpiredGiveaways(origin);

  const { action, giveawayId } = parsed.data;
  const [{ rows: gwRows }, { rows: uRows }] = await Promise.all([
    pool.query(`SELECT * FROM giveaways WHERE id = $1 LIMIT 1`, [giveawayId]),
    pool.query(
      `SELECT u.id, u.username, u.discord_id,
              (SELECT count(*)::int FROM redemptions r WHERE r.user_id = u.id) AS redeem_count
         FROM users u
        WHERE u.id = $1 LIMIT 1`,
      [user.id]
    ),
  ]);

  const gw = gwRows[0] as GiveawayRow | undefined;
  const uRow = uRows[0] as { id: string; username: string; discord_id: string | null; redeem_count: number } | undefined;
  if (!gw || !uRow) return NextResponse.json({ error: "Giveaway not found." }, { status: 404 });

  if (gw.status !== "active" || new Date(gw.ends_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "This giveaway has already ended." }, { status: 400 });
  }

  if (action === "leave") {
    await pool.query(
      `DELETE FROM giveaway_entries
        WHERE giveaway_id = $1
          AND (user_id = $2 OR ($3::text IS NOT NULL AND discord_id = $3))`,
      [giveawayId, uRow.id, uRow.discord_id]
    );
    if (gw.discord_channel_id && gw.discord_message_id) {
      after(() => updateDiscordGiveawayMessage(giveawayId, origin));
    }
    return NextResponse.json({ ok: true, entered: false });
  }

  if (gw.target_mode === "discord") {
    return NextResponse.json(
      { error: "This giveaway is Discord-only. Enter using the button in Discord." },
      { status: 400 }
    );
  }

  if (gw.min_redeems > 0 && uRow.redeem_count < gw.min_redeems) {
    return NextResponse.json(
      { error: `Requires at least ${gw.min_redeems} redeemed key(s) on KG Keys (you have ${uRow.redeem_count}).` },
      { status: 403 }
    );
  }

  let weight = 1;
  const needsDiscordCheck = gw.require_discord_member || Boolean(gw.required_role_id) || Boolean(gw.bonus_role_id);
  if (needsDiscordCheck) {
    if (!uRow.discord_id) {
      if (gw.require_discord_member || gw.required_role_id) {
        return NextResponse.json(
          { error: "Sign in with Discord (or enter via the Discord channel) to verify server membership." },
          { status: 403 }
        );
      }
    } else {
      const cfg = await getDiscordTicketConfigFast();
      if (cfg.resolvedBotToken && cfg.guild_id) {
        try {
          const member = await discordRest<{ roles?: string[] }>(
            cfg.resolvedBotToken,
            `/guilds/${cfg.guild_id}/members/${uRow.discord_id}`
          );
          const roles = Array.isArray(member.roles) ? member.roles : [];
          if (gw.required_role_id && !roles.includes(gw.required_role_id)) {
            return NextResponse.json(
              { error: "Your Discord account does not have the required server role for this giveaway." },
              { status: 403 }
            );
          }
          if (gw.bonus_role_id && roles.includes(gw.bonus_role_id)) {
            weight = Math.max(1, gw.bonus_multiplier);
          }
        } catch {
          if (gw.require_discord_member || gw.required_role_id) {
            return NextResponse.json(
              { error: "You must join our Discord server first before entering this giveaway." },
              { status: 403 }
            );
          }
        }
      }
    }
  }

  const { rows: dup } = await pool.query(
    `SELECT id, weight FROM giveaway_entries
      WHERE giveaway_id = $1 AND (user_id = $2 OR ($3::text IS NOT NULL AND discord_id = $3))
      LIMIT 1`,
    [giveawayId, uRow.id, uRow.discord_id]
  );

  if (dup[0]) {
    return NextResponse.json({ ok: true, entered: true, weight: dup[0].weight });
  }

  await pool.query(
    `INSERT INTO giveaway_entries (giveaway_id, user_id, discord_id, display_name, source, weight)
     VALUES ($1, $2, $3, $4, 'website', $5)`,
    [giveawayId, uRow.id, uRow.discord_id, uRow.username, weight]
  );

  if (gw.discord_channel_id && gw.discord_message_id) {
    after(() => updateDiscordGiveawayMessage(giveawayId, origin));
  }

  return NextResponse.json({ ok: true, entered: true, weight });
}
