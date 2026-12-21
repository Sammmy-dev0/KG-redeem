import { pool } from "./db";
import { normalizePurchaseUrl } from "./products";

export const FIXED_DISCORD_AVATAR_PATH = "/images/kg-discord-avatar.jpg";

let posterSchemaPromise: Promise<void> | null = null;

export function ensureDiscordPosterSchema() {
  if (!posterSchemaPromise) {
    posterSchemaPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS discord_webhook_presets (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          label text NOT NULL,
          webhook_enc bytea NOT NULL,
          webhook_masked text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS discord_post_logs (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          channel_label text,
          title text NOT NULL,
          color text NOT NULL DEFAULT '#e50914',
          sender_name text NOT NULL DEFAULT 'Kami Games Keys',
          description text NOT NULL,
          thumbnail_url text,
          banner_url text,
          buttons jsonb NOT NULL DEFAULT '[]'::jsonb,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `);
    })().catch((err) => {
      posterSchemaPromise = null;
      throw err;
    });
  }
  return posterSchemaPromise;
}

export function hexToDiscordColor(hex: string): number {
  const clean = hex.replace(/^#/, "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 0xe50914;
  return parseInt(clean, 16);
}

/**
 * Resolves any image link (relative /api/assets/... or /images/..., Google Drive share links,
 * Dropbox links, Imgur/Discord/CDN URLs, or bare domains) to a public HTTPS URL Discord can fetch.
 */
export function resolveDiscordImageUrl(raw: string | null | undefined, origin: string): string | undefined {
  const s = (raw ?? "").trim();
  if (!s) return undefined;
  if (/^(javascript|data|vbscript|file):/i.test(s)) {
    throw new Error("Unsafe image URL protocol.");
  }
  if (s.startsWith("/") && !s.startsWith("//")) {
    return `${origin.replace(/\/$/, "")}${s}`;
  }

  const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  let parsed: URL;
  try {
    parsed = new URL(withProto);
  } catch {
    throw new Error("Enter a valid image URL.");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Image URL must use http:// or https://.");
  }

  // Convert Google Drive share links -> direct view image link
  if (parsed.hostname === "drive.google.com") {
    const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/);
    const idParam = fileMatch?.[1] || parsed.searchParams.get("id");
    if (idParam) {
      return `https://drive.google.com/uc?export=view&id=${encodeURIComponent(idParam)}`;
    }
  }

  // Convert Dropbox preview links -> raw image link
  if (parsed.hostname.endsWith("dropbox.com")) {
    parsed.searchParams.delete("dl");
    parsed.searchParams.set("raw", "1");
    return parsed.toString();
  }

  return parsed.toString();
}

export type PosterButtonInput = {
  emoji?: string;
  label: string;
  url: string;
};

export function parseButtonEmoji(raw?: string): { name: string; id?: string; animated?: boolean } | undefined {
  const s = (raw ?? "").trim();
  if (!s) return undefined;
  // Support Discord custom emoji syntax <:name:id> or <a:name:id>
  const custom = s.match(/^<(a)?:([A-Za-z0-9_]+):(\d+)>$/);
  if (custom) {
    return { name: custom[2], id: custom[3], animated: Boolean(custom[1]) };
  }
  return { name: s };
}

export function buildDiscordPosterPayload(
  input: {
    senderName: string;
    title: string;
    color: string;
    description: string;
    thumbnailUrl?: string | null;
    bannerUrl?: string | null;
    buttons?: PosterButtonInput[];
  },
  origin: string
) {
  const baseOrigin = origin.replace(/\/$/, "");
  const thumb = resolveDiscordImageUrl(input.thumbnailUrl, baseOrigin);
  const banner = resolveDiscordImageUrl(input.bannerUrl, baseOrigin);

  const validButtons = (input.buttons ?? [])
    .filter((b) => b.label.trim() && b.url.trim())
    .slice(0, 5)
    .map((b) => {
      const normalizedUrl = normalizePurchaseUrl(b.url);
      if (!normalizedUrl) throw new Error(`Button "${b.label}" needs a URL.`);
      const fullUrl = normalizedUrl.startsWith("/") ? `${baseOrigin}${normalizedUrl}` : normalizedUrl;
      const emoji = parseButtonEmoji(b.emoji);
      return {
        type: 2,
        style: 5,
        label: b.label.trim().slice(0, 80),
        url: fullUrl,
        ...(emoji ? { emoji } : {}),
      };
    });

  return {
    username: input.senderName.trim().slice(0, 80) || "Kami Games Keys",
    avatar_url: `${baseOrigin}${FIXED_DISCORD_AVATAR_PATH}`,
    embeds: [
      {
        title: input.title.trim().slice(0, 256),
        color: hexToDiscordColor(input.color),
        description: input.description.slice(0, 4096),
        ...(thumb ? { thumbnail: { url: thumb } } : {}),
        ...(banner ? { image: { url: banner } } : {}),
      },
    ],
    ...(validButtons.length > 0 ? { components: [{ type: 1, components: validButtons }] } : {}),
  };
}

export async function postDiscordPosterWebhook(webhookUrl: string, payload: unknown) {
  const u = new URL(webhookUrl.trim());
  u.searchParams.set("with_components", "true");
  u.searchParams.set("wait", "true");

  const res = await fetch(u.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    const msg =
      (errBody as { message?: string } | null)?.message ||
      `Discord returned HTTP ${res.status}. Check webhook URL, image URLs, and button URLs.`;
    throw new Error(msg);
  }

  const data = (await res.json().catch(() => ({}))) as { id?: string };
  return { messageId: data.id ?? null };
}
