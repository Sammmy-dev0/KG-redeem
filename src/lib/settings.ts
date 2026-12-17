import { pool } from "./db";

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
};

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
};

export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const { rows } = await pool.query(
      `SELECT site_name, logo_url, description, banner_text, bg_color, secondary_color, card_color, accent_color,
              support_email, terms_text, privacy_text, maintenance_mode
         FROM site_settings WHERE id = 1`
    );
    return rows[0] ?? DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}
