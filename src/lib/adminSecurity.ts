import { pool } from "./db";
import { decrypt } from "./crypto";

export function isValidDiscordWebhookUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "https:") return false;
    if (u.hostname !== "discord.com" && u.hostname !== "discordapp.com" && u.hostname !== "ptb.discord.com" && u.hostname !== "canary.discord.com") {
      return false;
    }
    return /^\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(u.pathname);
  } catch {
    return false;
  }
}

export function maskWebhookUrl(url: string): string {
  try {
    const u = new URL(url);
    const parts = u.pathname.split("/").filter(Boolean);
    const id = parts[2] ?? "";
    const tok = parts[3] ?? "";
    return `https://${u.hostname}/api/webhooks/${id}/${tok.slice(0, 6)}••••••`;
  } catch {
    return "Configured";
  }
}

export async function getAdminDiscordWebhookUrl(): Promise<{ url: string | null; source: "db" | "env" | null }> {
  try {
    const { rows } = await pool.query(`SELECT admin_discord_webhook_enc FROM site_settings WHERE id = 1`);
    const enc = rows[0]?.admin_discord_webhook_enc as Buffer | null | undefined;
    if (enc) {
      const dec = decrypt(enc).trim();
      if (isValidDiscordWebhookUrl(dec)) return { url: dec, source: "db" };
    }
  } catch {
    // fallback cleanly to env var if schema/column isn't ready yet
  }
  const envUrl = process.env.ADMIN_DISCORD_WEBHOOK_URL?.trim();
  if (envUrl && isValidDiscordWebhookUrl(envUrl)) {
    return { url: envUrl, source: "env" };
  }
  return { url: null, source: null };
}

const COLORS = {
  info: 0x65d99a,
  warn: 0xf59e0b,
  danger: 0xef4444,
} as const;

/** Sends a non-fatal security alert embed to the configured admin Discord webhook. */
export async function sendAdminDiscordAlert(event: {
  title: string;
  description: string;
  severity?: "info" | "warn" | "danger";
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
}): Promise<boolean> {
  const { url } = await getAdminDiscordWebhookUrl();
  if (!url) return false;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "KG Keys Security",
        embeds: [
          {
            title: event.title,
            description: event.description,
            color: COLORS[event.severity ?? "info"],
            fields: event.fields ?? [],
            timestamp: new Date().toISOString(),
            footer: { text: "KG Keys Admin Security Monitor" },
          },
        ],
      }),
      signal: AbortSignal.timeout(2500),
    });
    return res.ok;
  } catch {
    return false;
  }
}
