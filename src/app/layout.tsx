import type { Metadata } from "next";
import { Instrument_Serif } from "next/font/google";
import { getSiteSettings, normalizeSiteTheme, resolveThemeColors } from "@/lib/settings";
import ThemeBackdrop from "@/components/ThemeBackdrop";
import "./globals.css";

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-serif-editorial",
  display: "swap",
});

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
    <html
      lang="en"
      style={style}
      className={`${instrumentSerif.variable} site-theme-${activeTheme}`}
      data-site-theme={activeTheme}
    >
      <body className="min-h-screen bg-[var(--vault-bg)] text-[#F5F7F5] antialiased">
        <ThemeBackdrop />
        <div className="relative z-[1]">{children}</div>
      </body>
    </html>
  );
}
