import type { Metadata } from "next";
import { getSiteSettings, normalizeSiteTheme, resolveThemeColors } from "@/lib/settings";
import "./globals.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSiteSettings();
  return {
    title: `${s.site_name} — Digital Key Redemption & Delivery`,
    description: s.description,
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const s = await getSiteSettings();
  const activeTheme = normalizeSiteTheme(s.theme);
  const colors = resolveThemeColors(s);
  const style = {
    "--vault-bg": colors.bg_color,
    "--vault-secondary": colors.secondary_color,
    "--vault-card": colors.card_color,
    "--vault-accent": colors.accent_color,
    "--vault-link": colors.link_color,
  } as React.CSSProperties;

  return (
    <html lang="en" style={style} className={`site-theme-${activeTheme}`} data-site-theme={activeTheme}>
      <body className="min-h-screen bg-[var(--vault-bg)] text-[#F5F7F5] antialiased">
        <div aria-hidden="true" className="aura-ambient-layer">
          <div className="aura-orb aura-orb-1" />
          <div className="aura-orb aura-orb-2" />
        </div>
        <div className="relative z-[1]">{children}</div>
      </body>
    </html>
  );
}
