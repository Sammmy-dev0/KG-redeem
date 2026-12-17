import type { Metadata } from "next";
import { getSiteSettings } from "@/lib/settings";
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
  const style = {
    "--vault-bg": s.bg_color,
    "--vault-secondary": s.secondary_color,
    "--vault-card": s.card_color,
    "--vault-accent": s.accent_color,
  } as React.CSSProperties;

  return (
    <html lang="en" style={style}>
      <body className="min-h-screen bg-[var(--vault-bg)] text-[#F5F7F5] antialiased">{children}</body>
    </html>
  );
}
