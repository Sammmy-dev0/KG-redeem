import { pool } from "./db";
import { cachedQuery, invalidateCacheTags, requestMemo } from "./cache";
import { normalizeSiteTheme, type SiteTheme } from "./theme";

export type { SiteTheme };
export { THEME_PRESETS, normalizeSiteTheme, resolveThemeColors } from "./theme";

export type SiteSettings = {
  site_name: string;
  logo_url: string | null;
  description: string;
  banner_text: string;
  bg_color: string;
  secondary_color: string;
  card_color: string;
  accent_color: string;
  support_email: string;
  terms_text: string;
  privacy_text: string;
  maintenance_mode: boolean;
  theme: SiteTheme;
};

let themeColumnEnsured = false;

export async function ensureSiteThemeColumn(): Promise<void> {
  if (themeColumnEnsured) return;
  try {
    await pool.query(`ALTER TABLE site_settings ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'classic'`);
    await pool.query(`ALTER TABLE site_settings DROP CONSTRAINT IF EXISTS site_settings_theme_check`);
    await pool.query(
      `ALTER TABLE site_settings ADD CONSTRAINT site_settings_theme_check CHECK (theme IN ('classic','aura','onyx','sellearn','halftone','prime'))`
    );
    themeColumnEnsured = true;
  } catch {
    // Table may not exist yet in cold unit tests
  }
}

export const DEFAULT_SETTINGS: SiteSettings = {
  site_name: "Kami Games Keys",
  logo_url: null,
  description: "Authorized digital product key redemption and instant delivery.",
  banner_text: "",
  bg_color: "#071B10",
  secondary_color: "#102719",
  card_color: "#153522",
  accent_color: "#65D99A",
  support_email: "support@example.com",
  terms_text: "Products delivered through this platform are subject to vendor terms and authorized distribution agreements.",
  privacy_text: "We store only the minimum account details required to authenticate your session and deliver your products. Credentials are encrypted at rest.",
  maintenance_mode: false,
  theme: "classic",
};

export async function invalidateSiteSettingsCache(): Promise<void> {
  await invalidateCacheTags("site-settings");
}

async function fetchSiteSettingsUncached(): Promise<SiteSettings> {
  const selectSql = `SELECT site_name, logo_url, description, banner_text, bg_color, secondary_color, card_color, accent_color,
                            support_email, terms_text, privacy_text, maintenance_mode, theme
                       FROM site_settings WHERE id = 1`;
  try {
    const { rows } = await pool.query(selectSql);
    const row = rows[0];
    if (!row) return DEFAULT_SETTINGS;
    return {
      ...row,
      theme: normalizeSiteTheme(row.theme),
    };
  } catch (err: unknown) {
    // Only run schema migration lazily if theme column does not exist yet (42703)
    if ((err as { code?: string })?.code === "42703") {
      try {
        await ensureSiteThemeColumn();
        const { rows } = await pool.query(selectSql);
        const row = rows[0];
        if (row) return { ...row, theme: normalizeSiteTheme(row.theme) };
      } catch {
        // ignore fallback failure
      }
    }
    return DEFAULT_SETTINGS;
  }
}

export const getSiteSettings = requestMemo(async (): Promise<SiteSettings> => {
  return cachedQuery("site-settings-v1", ["site-settings"], 60, fetchSiteSettingsUncached);
});
