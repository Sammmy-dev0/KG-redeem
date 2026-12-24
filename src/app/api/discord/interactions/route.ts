import { after, NextResponse } from "next/server";
import { pool } from "@/lib/db";

export const preferredRegion = "iad1";
import {
  BOT_CHANNEL_ALLOW,
  buildOpenTicketModal,
  buildWelcomeEmbedPayload,
  CREATOR_CHANNEL_ALLOW,
  discordRest,
  extractModalValues,
  fetchAllChannelMessages,
  formatTicketChannelName,
  getDiscordTicketConfigFast,
  getTicketOpenContextFast,
  memberIsStaff,
  PERM_VIEW_CHANNEL,
  renderTranscriptHtml,
  sendDiscordFileMessage,
  STAFF_CHANNEL_ALLOW,
  verifyDiscordSignature,
  type DiscordTicketPanel,
} from "@/lib/discordBot";
import { getRequestOrigin } from "@/lib/discord";
import {
  ensureGiveawaysSchema,
  finalizeExpiredGiveaways,
  type GiveawayRow,
  updateDiscordGiveawayMessage,
} from "@/lib/giveaways";

const J = (d: unknown, status = 200) => NextResponse.json(d, { status });
const EPHEMERAL = 64;

type DiscordInteraction = {
  id: string;
  application_id: string;
  type: number;
  token: string;
  guild_id?: string;
  channel_id?: string;
  member?: {
    permissions?: string;
    roles?: string[];
    user?: { id: string; username: string; global_name?: string };
  };
  user?: { id: string; username: string; global_name?: string };
  data?: {
    custom_id?: string;
    values?: string[];
    components?: unknown[];
  };
};

async function patchOriginal(appId: string, token: string, body: Record<string, unknown>) {
  await fetch(`https://discord.com/api/v10/webhooks/${appId}/${token}/messages/@original`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
}

function getUserInfo(interaction: DiscordInteraction) {
  const u = interaction.member?.user || interaction.user;
  return {
    id: u?.id || "",
    name: u?.global_name || u?.username || "Customer",
    username: u?.username || "user",
  };
}

export async function POST(req: Request) {
  const rawBody = await req.text();
  const sig = req.headers.get("x-signature-ed25519");
  const ts = req.headers.get("x-signature-timestamp");

  const config = await getDiscordTicketConfigFast();
  const publicKey = config.resolvedPublicKey;
  if (!publicKey || !verifyDiscordSignature(rawBody, sig, ts, publicKey)) {
    console.warn("discord interactions rejected", {
      hasPublicKey: Boolean(publicKey),
      pubLen: publicKey.length,
      hasSig: Boolean(sig),
      sigLen: sig?.length ?? 0,
      hasTs: Boolean(ts),
    });
    return new Response("Invalid request signature", { status: 401 });
  }

  let interaction: DiscordInteraction;
  try {
    interaction = JSON.parse(rawBody) as DiscordInteraction;
  } catch {
    return J({ error: "Invalid JSON" }, 400);
  }

  // 1. PING handshake
  if (interaction.type === 1) {
    return J({ type: 1 });
  }

  const appId = interaction.application_id || config.application_id;
  const user = getUserInfo(interaction);
  const isStaff = memberIsStaff(interaction.member, config.staff_role_ids);

  // 2. BUTTONS & SELECT MENUS (MESSAGE_COMPONENT)
  if (interaction.type === 3) {
    const customId = interaction.data?.custom_id || "";
    const parts = customId.split(":");

    // Giveaway enter/leave buttons: kg_gw:<enter|leave>:<giveawayId>
    if (parts[0] === "kg_gw") {
      const gwAction = parts[1];
      const giveawayId = parts[2];
      const origin = getRequestOrigin(req);

      if (gwAction === "enter" || gwAction === "leave") {
        after(async () => {
          try {
            await ensureGiveawaysSchema();
            await finalizeExpiredGiveaways(origin);
            const { rows: gwRows } = await pool.query(
              `SELECT g.*, p.name AS product_name
                 FROM giveaways g
                 LEFT JOIN products p ON p.id = g.product_id
                WHERE g.id = $1 LIMIT 1`,
              [giveawayId]
            );
            const gw = gwRows[0] as GiveawayRow | undefined;
            if (!gw) {
              await patchOriginal(appId, interaction.token, { content: "❌ This giveaway no longer exists." });
              return;
            }
            if (gw.status !== "active" || new Date(gw.ends_at).getTime() <= Date.now()) {
              await patchOriginal(appId, interaction.token, { content: "⏰ This giveaway has already ended!" });
              return;
            }

            if (gwAction === "leave") {
              await pool.query(
                `DELETE FROM giveaway_entries WHERE giveaway_id = $1 AND discord_id = $2`,
                [giveawayId, user.id]
              );
              await updateDiscordGiveawayMessage(giveawayId, origin);
              await patchOriginal(appId, interaction.token, {
                content: `You have left the **${gw.title}** giveaway.`,
                components: [],
              });
              return;
            }

            if (gw.target_mode === "website") {
              await patchOriginal(appId, interaction.token, {
                content: `🌐 Entries for this giveaway are only accepted on the website: ${origin}/dashboard/giveaways`,
              });
              return;
            }

            const memberRoles = Array.isArray(interaction.member?.roles) ? interaction.member.roles : [];
            if (gw.required_role_id && !memberRoles.includes(gw.required_role_id)) {
              await patchOriginal(appId, interaction.token, {
                content: `⛔ You need the <@&${gw.required_role_id}> role to enter **${gw.title}**.`,
              });
              return;
            }

            // Look up linked KG Keys site account (for min_redeems check & auto site win view)
            const { rows: userRows } = await pool.query(
              `SELECT id, username FROM users WHERE discord_id = $1 LIMIT 1`,
              [user.id]
            );
            const linkedUser = userRows[0] as { id: string; username: string } | undefined;

            if (gw.min_redeems > 0) {
              if (!linkedUser) {
                await patchOriginal(appId, interaction.token, {
                  content: `🔑 **${gw.title}** requires at least **${gw.min_redeems}** redeemed key(s) on KG Keys. Sign in with Discord at ${origin}/login first.`,
                });
                return;
              }
              const { rows: rCnt } = await pool.query(
                `SELECT count(*)::int AS c FROM redemptions WHERE user_id = $1`,
                [linkedUser.id]
              );
              if ((rCnt[0]?.c ?? 0) < gw.min_redeems) {
                await patchOriginal(appId, interaction.token, {
                  content: `🔑 You need at least **${gw.min_redeems}** redeemed key(s) on KG Keys to enter (you have ${rCnt[0]?.c ?? 0}).`,
                });
                return;
              }
            }

            const { rows: existing } = await pool.query(
              `SELECT id, weight FROM giveaway_entries
                WHERE giveaway_id = $1 AND (discord_id = $2 OR ($3::uuid IS NOT NULL AND user_id = $3))
                LIMIT 1`,
              [giveawayId, user.id, linkedUser?.id ?? null]
            );

            if (existing[0]) {
              await patchOriginal(appId, interaction.token, {
                content: `✅ You are already entered in **${gw.title}** (${existing[0].weight}× entries). Good luck!`,
                components: [
                  {
                    type: 1,
                    components: [
                      {
                        type: 2,
                        style: 4,
                        custom_id: `kg_gw:leave:${giveawayId}`,
                        label: "Leave Giveaway",
                      },
                    ],
                  },
                ],
              });
              return;
            }

            const weight =
              gw.bonus_role_id && memberRoles.includes(gw.bonus_role_id)
                ? Math.max(1, gw.bonus_multiplier)
                : 1;

            await pool.query(
              `INSERT INTO giveaway_entries (giveaway_id, user_id, discord_id, display_name, source, weight)
               VALUES ($1, $2, $3, $4, 'discord', $5)`,
              [giveawayId, linkedUser?.id ?? null, user.id, user.name, weight]
            );

            await updateDiscordGiveawayMessage(giveawayId, origin);
            await patchOriginal(appId, interaction.token, {
              content:
                weight > 1
                  ? `🎉 **Entry Confirmed!** You received **${weight}× bonus entries** in **${gw.title}**! Good luck!`
                  : `🎉 **Entry Confirmed!** You're entered into **${gw.title}**. Good luck!`,
            });
          } catch (err) {
            await patchOriginal(appId, interaction.token, {
              content: `❌ Could not process giveaway entry: ${(err as Error).message}`,
            });
          }
        });
        return J({ type: 5, data: { flags: EPHEMERAL } });
      }

      return J({ type: 4, data: { flags: EPHEMERAL, content: "Unknown giveaway action." } });
    }

    // Format: kg_tkt:<action>:<targetId>[:<extra>]
    if (parts[0] !== "kg_tkt") {
      return J({ type: 4, data: { flags: EPHEMERAL, content: "Unknown button action." } });
    }
    const action = parts[1];
    const targetId = parts[2];
    const extra = parts.slice(3).join(":");

    if (action === "open") {
      const { panel, openChannelIds } = await getTicketOpenContextFast(
        targetId,
        user.id,
        config.max_open_per_user
      );

      if (!panel) {
        return J({
          type: 4,
          data: { flags: EPHEMERAL, content: "❌ This ticket panel no longer exists. Ask an admin to send a new panel." },
        });
      }

      if (config.max_open_per_user > 0 && openChannelIds.length >= config.max_open_per_user) {
        const list = openChannelIds.map((cid) => `<#${cid}>`).join(", ");
        return J({
          type: 4,
          data: {
            flags: EPHEMERAL,
            content: `⚠️ You already have ${openChannelIds.length} open ticket(s): ${list}. Please use your existing ticket channel.`,
          },
        });
      }

      return J(buildOpenTicketModal(panel, extra ? decodeURIComponent(extra) : undefined));
    }

    if (action === "claim") {
      if (!isStaff) {
        return J({ type: 4, data: { flags: EPHEMERAL, content: "⛔ Only Admins or Support Staff can claim tickets." } });
      }
      if (!config.resolvedBotToken) {
        return J({ type: 4, data: { flags: EPHEMERAL, content: "❌ Bot token is not configured in Admin Panel." } });
      }
      const botToken = config.resolvedBotToken;
      after(async () => {
        try {
          const { rows } = await pool.query(
            `UPDATE discord_tickets
                SET claimed_by_id = $2, claimed_by_name = $3
              WHERE id = $1 AND status = 'open' AND claimed_by_id IS NULL
          RETURNING *`,
            [targetId, user.id, user.name]
          );
          const ticket = rows[0];
          if (!ticket) {
            await patchOriginal(appId, interaction.token, {
              content: "⚠️ This ticket is already claimed or closed.",
            });
            return;
          }

          const { rows: pRows } = await pool.query(`SELECT * FROM discord_ticket_panels WHERE id = $1`, [ticket.panel_id]);
          const panel = (pRows[0] as DiscordTicketPanel | undefined) ?? {
            name: ticket.panel_type === "purchase" ? "Purchase Products" : "Support",
            panel_type: ticket.panel_type,
            accent_color: ticket.panel_type === "purchase" ? "#e50914" : "#6c5ce7",
            field1_label: "Details",
            field2_label: "Additional Info",
            welcome_title: "Ticket Opened",
            welcome_description: "Staff will be with you shortly.",
          };

          if (ticket.welcome_message_id) {
            const updatedWelcome = buildWelcomeEmbedPayload({
              ticketId: ticket.id,
              ticketNumber: ticket.ticket_number,
              panel,
              creatorDiscordId: ticket.creator_discord_id,
              staffRoleIds: config.staff_role_ids,
              topic: ticket.topic,
              field1Value: ticket.field1_value,
              field2Value: ticket.field2_value,
              claimedById: user.id,
            });
            await discordRest(
              botToken,
              `/channels/${ticket.channel_id}/messages/${ticket.welcome_message_id}`,
              { method: "PATCH", body: updatedWelcome }
            );
          }

          await discordRest(botToken, `/channels/${ticket.channel_id}/messages`, {
            method: "POST",
            body: {
              embeds: [
                {
                  description: `✋ **Ticket claimed** by <@${user.id}>.`,
                  color: 0x248046,
                },
              ],
            },
          });

          await patchOriginal(appId, interaction.token, {
            content: `✅ You claimed Ticket #${String(ticket.ticket_number).padStart(4, "0")}.`,
          });
        } catch (err) {
          await patchOriginal(appId, interaction.token, {
            content: `❌ Failed to claim ticket: ${(err as Error).message}`,
          });
        }
      });
      return J({ type: 5, data: { flags: EPHEMERAL } });
    }

    if (action === "close_ask") {
      const { rows } = await pool.query(
        `SELECT id, ticket_number, creator_discord_id, status FROM discord_tickets WHERE id = $1 LIMIT 1`,
        [targetId]
      );
      const t = rows[0];
      if (!t || t.status !== "open") {
        return J({ type: 4, data: { flags: EPHEMERAL, content: "⚠️ This ticket is already closed." } });
      }
      if (!isStaff && t.creator_discord_id !== user.id) {
        return J({ type: 4, data: { flags: EPHEMERAL, content: "⛔ Only the ticket owner or staff can close this ticket." } });
      }
      const numStr = String(t.ticket_number).padStart(4, "0");
      return J({
        type: 4,
        data: {
          flags: EPHEMERAL,
          embeds: [
            {
              title: `🔒 Confirm Close Ticket #${numStr}?`,
              description:
                "Closing saves the `.html` transcript, posts the summary to the Staff Log channel, and deletes this private channel.",
              color: 0xda373c,
            },
          ],
          components: [
            {
              type: 1,
              components: [
                {
                  type: 2,
                  style: 4,
                  custom_id: `kg_tkt:close_confirm:${t.id}`,
                  label: "Confirm Close",
                  emoji: { name: "🔒" },
                },
                {
                  type: 2,
                  style: 2,
                  custom_id: `kg_tkt:close_cancel:${t.id}`,
                  label: "Cancel",
                },
              ],
            },
          ],
        },
      });
    }

    if (action === "close_cancel") {
      return J({
        type: 7,
        data: { content: "Close cancelled.", embeds: [], components: [] },
      });
    }

    if (action === "close_confirm") {
      if (!config.resolvedBotToken) {
        return J({ type: 4, data: { flags: EPHEMERAL, content: "❌ Bot token missing." } });
      }
      const botToken = config.resolvedBotToken;
      after(async () => {
        try {
          const { rows } = await pool.query(
            `UPDATE discord_tickets
                SET status = 'closed', closed_by_id = $2, closed_by_name = $3, closed_at = now()
              WHERE id = $1 AND status = 'open'
          RETURNING *`,
            [targetId, user.id, user.name]
          );
          const ticket = rows[0];
          if (!ticket) {
            await patchOriginal(appId, interaction.token, {
              content: "⚠️ Ticket was already closed.",
              embeds: [],
              components: [],
            });
            return;
          }

          const { rows: pRows } = await pool.query(`SELECT name FROM discord_ticket_panels WHERE id = $1`, [ticket.panel_id]);
          const panelName = (pRows[0]?.name as string | undefined) || (ticket.panel_type === "purchase" ? "Purchase Products" : "Support");
          const numStr = String(ticket.ticket_number).padStart(4, "0");

          const messages = await fetchAllChannelMessages(botToken, ticket.channel_id).catch(() => []);
          const html = renderTranscriptHtml({
            ticketNumber: ticket.ticket_number,
            panelName,
            creatorUsername: ticket.creator_username,
            topic: ticket.topic,
            messages,
          });

          await pool.query(
            `UPDATE discord_tickets SET transcript_html = $2, message_count = $3 WHERE id = $1`,
            [ticket.id, html, messages.length]
          );

          const filename = `transcript-${ticket.panel_type === "purchase" ? "buy" : "ticket"}-${numStr}.html`;
          const logFields: Array<{ name: string; value: string; inline?: boolean }> = [
            { name: "Panel", value: panelName, inline: true },
            { name: "Opened By", value: `<@${ticket.creator_discord_id}>`, inline: true },
            { name: "Closed By", value: `<@${user.id}>`, inline: true },
            { name: "Claimed By", value: ticket.claimed_by_id ? `<@${ticket.claimed_by_id}>` : "Unclaimed", inline: true },
            { name: "Messages", value: String(messages.length), inline: true },
          ];
          if (ticket.topic) logFields.push({ name: "Topic", value: ticket.topic, inline: true });
          if (ticket.field1_value) logFields.push({ name: "Submitted Info", value: ticket.field1_value.slice(0, 500), inline: false });

          let dmSent = false;
          if (config.auto_dm_transcript) {
            try {
              const dm = await discordRest<{ id: string }>(botToken, `/users/@me/channels`, {
                method: "POST",
                body: { recipient_id: ticket.creator_discord_id },
              });
              await sendDiscordFileMessage(
                botToken,
                dm.id,
                {
                  embeds: [
                    {
                      title: `📕 Ticket #${numStr} Closed — ${panelName}`,
                      description: "Thank you for contacting **KG Keys**. Attached is the complete transcript of your ticket.",
                      color: 0x6c5ce7,
                      timestamp: new Date().toISOString(),
                    },
                  ],
                },
                { name: filename, content: html }
              );
              dmSent = true;
            } catch {
              dmSent = false;
            }
          }

          if (config.log_channel_id) {
            await sendDiscordFileMessage(
              botToken,
              config.log_channel_id,
              {
                embeds: [
                  {
                    title: `📕 Ticket Closed — #${numStr}`,
                    color: 0xef4444,
                    fields: [
                      ...logFields,
                      {
                        name: "Customer DM Transcript",
                        value: config.auto_dm_transcript
                          ? dmSent
                            ? "✅ Sent to DM"
                            : "⚠️ User has DMs disabled"
                          : "Disabled",
                        inline: true,
                      },
                    ],
                    timestamp: new Date().toISOString(),
                  },
                ],
              },
              { name: filename, content: html }
            ).catch(() => null);
          }

          await patchOriginal(appId, interaction.token, {
            content: `✅ Ticket #${numStr} archived & logged. Deleting channel…`,
            embeds: [],
            components: [],
          });

          await discordRest(botToken, `/channels/${ticket.channel_id}`, { method: "DELETE" }).catch(() => null);
        } catch (err) {
          await patchOriginal(appId, interaction.token, {
            content: `❌ Error closing ticket: ${(err as Error).message}`,
          });
        }
      });
      return J({ type: 5, data: { flags: EPHEMERAL } });
    }

    if (action === "add_ask") {
      if (!isStaff) {
        return J({ type: 4, data: { flags: EPHEMERAL, content: "⛔ Only Admins or Support Staff can add members." } });
      }
      return J({
        type: 4,
        data: {
          flags: EPHEMERAL,
          content: "➕ Select a server member to add to this private ticket channel:",
          components: [
            {
              type: 1,
              components: [
                {
                  type: 5, // User Select
                  custom_id: `kg_tkt:add_sel:${targetId}`,
                  placeholder: "Pick user(s) to add...",
                  min_values: 1,
                  max_values: 5,
                },
              ],
            },
          ],
        },
      });
    }

    if (action === "add_sel") {
      if (!isStaff || !config.resolvedBotToken) {
        return J({ type: 4, data: { flags: EPHEMERAL, content: "⛔ Staff permission & bot token required." } });
      }
      const selected = interaction.data?.values ?? [];
      const botToken = config.resolvedBotToken;
      after(async () => {
        try {
          const { rows } = await pool.query(`SELECT id, channel_id, added_member_ids FROM discord_tickets WHERE id = $1`, [targetId]);
          const ticket = rows[0];
          if (!ticket) return;
          for (const uid of selected) {
            await discordRest(botToken, `/channels/${ticket.channel_id}/permissions/${uid}`, {
              method: "PUT",
              body: { type: 1, allow: CREATOR_CHANNEL_ALLOW, deny: "0" },
            });
          }
          const merged = Array.from(new Set([...(Array.isArray(ticket.added_member_ids) ? ticket.added_member_ids : []), ...selected]));
          await pool.query(`UPDATE discord_tickets SET added_member_ids = $2::jsonb WHERE id = $1`, [targetId, JSON.stringify(merged)]);
          const mentions = selected.map((uid) => `<@${uid}>`).join(", ");
          await discordRest(botToken, `/channels/${ticket.channel_id}/messages`, {
            method: "POST",
            body: { embeds: [{ description: `➕ Added ${mentions} to this ticket (by <@${user.id}>).`, color: 0x248046 }] },
          });
          await patchOriginal(appId, interaction.token, {
            content: `✅ Added ${mentions} to the ticket channel.`,
            components: [],
          });
        } catch (err) {
          await patchOriginal(appId, interaction.token, {
            content: `❌ Failed to add member: ${(err as Error).message}`,
            components: [],
          });
        }
      });
      return J({ type: 7, data: { content: "Adding member(s)…", components: [] } });
    }

    if (action === "rem_ask") {
      if (!isStaff) {
        return J({ type: 4, data: { flags: EPHEMERAL, content: "⛔ Only Admins or Support Staff can remove members." } });
      }
      return J({
        type: 4,
        data: {
          flags: EPHEMERAL,
          content: "➖ Select a member to remove from this private ticket channel:",
          components: [
            {
              type: 1,
              components: [
                {
                  type: 5, // User Select
                  custom_id: `kg_tkt:rem_sel:${targetId}`,
                  placeholder: "Pick user(s) to remove...",
                  min_values: 1,
                  max_values: 5,
                },
              ],
            },
          ],
        },
      });
    }

    if (action === "rem_sel") {
      if (!isStaff || !config.resolvedBotToken) {
        return J({ type: 4, data: { flags: EPHEMERAL, content: "⛔ Staff permission & bot token required." } });
      }
      const selected = interaction.data?.values ?? [];
      const botToken = config.resolvedBotToken;
      after(async () => {
        try {
          const { rows } = await pool.query(`SELECT id, channel_id, creator_discord_id, added_member_ids FROM discord_tickets WHERE id = $1`, [targetId]);
          const ticket = rows[0];
          if (!ticket) return;
          const filtered = selected.filter((uid) => uid !== ticket.creator_discord_id);
          for (const uid of filtered) {
            await discordRest(botToken, `/channels/${ticket.channel_id}/permissions/${uid}`, {
              method: "DELETE",
            });
          }
          const existing = Array.isArray(ticket.added_member_ids) ? ticket.added_member_ids : [];
          const next = existing.filter((uid: string) => !filtered.includes(uid));
          await pool.query(`UPDATE discord_tickets SET added_member_ids = $2::jsonb WHERE id = $1`, [targetId, JSON.stringify(next)]);
          if (filtered.length > 0) {
            const mentions = filtered.map((uid) => `<@${uid}>`).join(", ");
            await discordRest(botToken, `/channels/${ticket.channel_id}/messages`, {
              method: "POST",
              body: { embeds: [{ description: `➖ Removed ${mentions} from this ticket (by <@${user.id}>).`, color: 0xda373c }] },
            });
            await patchOriginal(appId, interaction.token, {
              content: `✅ Removed ${mentions} from this ticket.`,
              components: [],
            });
          } else {
            await patchOriginal(appId, interaction.token, {
              content: "⚠️ You cannot remove the original ticket creator; click **Close** to close the ticket instead.",
              components: [],
            });
          }
        } catch (err) {
          await patchOriginal(appId, interaction.token, {
            content: `❌ Failed to remove member: ${(err as Error).message}`,
            components: [],
          });
        }
      });
      return J({ type: 7, data: { content: "Removing member(s)…", components: [] } });
    }

    if (action === "dm_tx") {
      if (!isStaff) {
        return J({ type: 4, data: { flags: EPHEMERAL, content: "⛔ Only Admins or Support Staff can send DM transcripts." } });
      }
      if (!config.resolvedBotToken) {
        return J({ type: 4, data: { flags: EPHEMERAL, content: "❌ Bot token missing." } });
      }
      const botToken = config.resolvedBotToken;
      after(async () => {
        try {
          const { rows } = await pool.query(`SELECT * FROM discord_tickets WHERE id = $1 LIMIT 1`, [targetId]);
          const ticket = rows[0];
          if (!ticket) {
            await patchOriginal(appId, interaction.token, { content: "❌ Ticket not found." });
            return;
          }
          const { rows: pRows } = await pool.query(`SELECT name FROM discord_ticket_panels WHERE id = $1`, [ticket.panel_id]);
          const panelName = (pRows[0]?.name as string | undefined) || (ticket.panel_type === "purchase" ? "Purchase Products" : "Support");
          const numStr = String(ticket.ticket_number).padStart(4, "0");

          const messages = await fetchAllChannelMessages(botToken, ticket.channel_id);
          const html = renderTranscriptHtml({
            ticketNumber: ticket.ticket_number,
            panelName,
            creatorUsername: ticket.creator_username,
            topic: ticket.topic,
            messages,
          });
          await pool.query(`UPDATE discord_tickets SET transcript_html = $2, message_count = $3 WHERE id = $1`, [
            ticket.id,
            html,
            messages.length,
          ]);

          const filename = `transcript-${ticket.panel_type === "purchase" ? "buy" : "ticket"}-${numStr}.html`;
          const dm = await discordRest<{ id: string }>(botToken, `/users/@me/channels`, {
            method: "POST",
            body: { recipient_id: ticket.creator_discord_id },
          });
          await sendDiscordFileMessage(
            botToken,
            dm.id,
            {
              embeds: [
                {
                  title: `📩 Ticket #${numStr} Transcript — ${panelName}`,
                  description: `Sent by staff member <@${user.id}>. Attached is your current chat transcript.`,
                  color: 0x5865f2,
                  timestamp: new Date().toISOString(),
                },
              ],
            },
            { name: filename, content: html }
          );

          await patchOriginal(appId, interaction.token, {
            content: `✅ Sent \`${filename}\` directly to <@${ticket.creator_discord_id}>'s DM!`,
          });
        } catch (err) {
          await patchOriginal(appId, interaction.token, {
            content: `⚠️ Could not DM customer (they may have server DMs turned off): ${(err as Error).message}`,
          });
        }
      });
      return J({ type: 5, data: { flags: EPHEMERAL } });
    }
  }

  // 3. MODAL SUBMISSION (MODAL_SUBMIT = 5)
  if (interaction.type === 5) {
    const customId = interaction.data?.custom_id || "";
    const parts = customId.split(":");
    if (parts[0] !== "kg_tkt" || parts[1] !== "submit") {
      return J({ type: 4, data: { flags: EPHEMERAL, content: "Unknown modal submission." } });
    }
    const panelId = parts[2];
    const values = extractModalValues(interaction.data?.components);
    const topicVal = values.topic || null;
    const field1Val = values.field1 || null;
    const field2Val = values.field2 || null;

    if (!config.resolvedBotToken) {
      return J({
        type: 4,
        data: { flags: EPHEMERAL, content: "❌ Discord Bot Token is not configured in Admin Panel yet." },
      });
    }
    const botToken = config.resolvedBotToken;
    const guildId = interaction.guild_id || config.guild_id;

    after(async () => {
      try {
        const [{ rows: panelRows }, { rows: openRows }] = await Promise.all([
          pool.query(`SELECT * FROM discord_ticket_panels WHERE id = $1 LIMIT 1`, [panelId]),
          pool.query(
            `SELECT channel_id FROM discord_tickets WHERE creator_discord_id = $1 AND status = 'open' ORDER BY created_at DESC`,
            [user.id]
          ),
        ]);

        const panel = panelRows[0] as DiscordTicketPanel | undefined;
        if (!panel) {
          await patchOriginal(appId, interaction.token, { content: "❌ Ticket panel configuration was not found." });
          return;
        }

        if (config.max_open_per_user > 0 && openRows.length >= config.max_open_per_user) {
          const list = openRows.map((r) => `<#${r.channel_id}>`).join(", ");
          await patchOriginal(appId, interaction.token, {
            content: `⚠️ You already have an open ticket: ${list}`,
          });
          return;
        }

        const {
          rows: [numRow],
        } = await pool.query(
          `UPDATE discord_ticket_config
              SET next_ticket_number = next_ticket_number + 1
            WHERE id = 1
        RETURNING next_ticket_number - 1 AS ticket_number`
        );
        const ticketNumber = Number(numRow?.ticket_number || 1);
        const numStr = String(ticketNumber).padStart(4, "0");

        const categoryId =
          panel.category_id ||
          (panel.panel_type === "purchase"
            ? config.purchase_category_id || config.support_category_id
            : config.support_category_id) ||
          undefined;

        const overwrites = [
          { id: guildId, type: 0, deny: PERM_VIEW_CHANNEL.toString(), allow: "0" },
          { id: user.id, type: 1, allow: CREATOR_CHANNEL_ALLOW, deny: "0" },
          ...(appId ? [{ id: appId, type: 1, allow: BOT_CHANNEL_ALLOW, deny: "0" }] : []),
          ...config.staff_role_ids.map((rid) => ({
            id: rid,
            type: 0,
            allow: STAFF_CHANNEL_ALLOW,
            deny: "0",
          })),
        ];

        const channelName = formatTicketChannelName(
          config.channel_name_format,
          ticketNumber,
          panel.panel_type,
          user.username
        );

        const createdCh = await discordRest<{ id: string }>(botToken, `/guilds/${guildId}/channels`, {
          method: "POST",
          body: {
            name: channelName,
            type: 0,
            ...(categoryId ? { parent_id: categoryId } : {}),
            topic: `KG Keys Ticket #${numStr} (${panel.name}) | User ID: ${user.id}`,
            permission_overwrites: overwrites,
          },
        });

        const {
          rows: [ticketRow],
        } = await pool.query(
          `INSERT INTO discord_tickets (
            ticket_number, panel_id, panel_type, guild_id, channel_id,
            creator_discord_id, creator_username, topic, field1_value, field2_value
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
          RETURNING *`,
          [
            ticketNumber,
            panel.id,
            panel.panel_type,
            guildId,
            createdCh.id,
            user.id,
            user.username,
            topicVal,
            field1Val,
            field2Val,
          ]
        );

        const welcomePayload = buildWelcomeEmbedPayload({
          ticketId: ticketRow.id,
          ticketNumber,
          panel,
          creatorDiscordId: user.id,
          staffRoleIds: config.staff_role_ids,
          topic: topicVal,
          field1Value: field1Val,
          field2Value: field2Val,
        });

        const sentWelcome = await discordRest<{ id: string }>(
          botToken,
          `/channels/${createdCh.id}/messages`,
          { method: "POST", body: welcomePayload }
        );

        await pool.query(`UPDATE discord_tickets SET welcome_message_id = $2 WHERE id = $1`, [
          ticketRow.id,
          sentWelcome.id,
        ]);

        if (config.notify_channel_id) {
          const staffPing = config.staff_role_ids.map((id) => `<@&${id}>`).join(" ");
          await discordRest(botToken, `/channels/${config.notify_channel_id}/messages`, {
            method: "POST",
            body: {
              content: staffPing || undefined,
              embeds: [
                {
                  title: `🔔 New ${panel.panel_type === "purchase" ? "Purchase" : "Support"} Ticket #${numStr}`,
                  description: `**Channel:** <#${createdCh.id}>\n**Customer:** <@${user.id}>${
                    topicVal ? `\n**Topic:** ${topicVal}` : ""
                  }${field1Val ? `\n**Details:** ${field1Val.slice(0, 300)}` : ""}`,
                  color: 0x5865f2,
                  timestamp: new Date().toISOString(),
                },
              ],
            },
          }).catch(() => null);
        }

        await patchOriginal(appId, interaction.token, {
          content: `✅ Your private ticket channel has been created: <#${createdCh.id}>`,
        });
      } catch (err) {
        await patchOriginal(appId, interaction.token, {
          content: `❌ Could not create ticket channel: ${(err as Error).message}`,
        });
      }
    });

    return J({ type: 5, data: { flags: EPHEMERAL } });
  }

  return J({ type: 4, data: { flags: EPHEMERAL, content: "Unsupported interaction." } });
}
