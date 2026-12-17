import Link from "next/link";
import { redirect } from "next/navigation";
import { KeyRound, ShieldCheck, Zap, ArrowRight } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getSiteSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();
  if (user) redirect("/dashboard");
  const settings = await getSiteSettings();

  return (
    <div className="min-h-screen bg-gradient-to-b from-[var(--vault-bg)] via-[var(--vault-secondary)] to-[var(--vault-bg)] text-[#F5F7F5]">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <div className="flex items-center gap-3">
          {settings.logo_url ? (
            <img src={settings.logo_url} alt={settings.site_name} className="h-9 w-9 rounded-xl object-cover" />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]">
              <KeyRound className="h-5 w-5" />
            </div>
          )}
          <span className="text-xl font-bold tracking-tight text-[var(--vault-accent)]">{settings.site_name}</span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/admin"
            className="rounded-xl border border-white/15 px-3.5 py-2 text-sm font-medium text-[#A5B5A9] transition hover:bg-white/5 hover:text-white"
          >
            Admin Panel
          </Link>
          <Link
            href="/login"
            className="rounded-xl border border-white/15 px-4 py-2 text-sm font-medium text-[#F5F7F5] transition hover:bg-white/5"
          >
            Log in
          </Link>
          <Link
            href="/signup"
            className="rounded-xl bg-[var(--vault-accent)] px-4 py-2 text-sm font-semibold text-[#071B10] transition hover:brightness-110"
          >
            Sign up
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-24 pt-12 text-center sm:px-6 sm:pt-20">
        <span className="inline-flex items-center gap-2 rounded-full border border-[var(--vault-accent)]/30 bg-[var(--vault-accent)]/10 px-4 py-1.5 text-xs font-medium text-[var(--vault-accent)]">
          <ShieldCheck className="h-4 w-4" /> Authorized Instant Digital Delivery
        </span>
        <h1 className="mt-6 text-4xl font-bold tracking-tight sm:text-6xl">Your Key. Your Access.</h1>
        <p className="mx-auto mt-5 max-w-2xl text-base text-[#A5B5A9] sm:text-lg">
          Redeem your activation key and access your digital products in seconds. {settings.description}
        </p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-2xl bg-[var(--vault-accent)] px-7 py-3.5 font-semibold text-[#071B10] shadow-lg shadow-black/30 transition hover:brightness-110"
          >
            Redeem a Key <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/signup"
            className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-[var(--vault-card)]/60 px-7 py-3.5 font-medium transition hover:bg-[var(--vault-card)]"
          >
            Create Customer Account
          </Link>
        </div>

        <div className="mt-16 grid gap-5 text-left sm:grid-cols-3">
          {[
            {
              icon: Zap,
              title: "1-2 Second Delivery",
              desc: "Atomic database transactions verify your 16-character key and deliver your product immediately.",
            },
            {
              icon: ShieldCheck,
              title: "Encrypted Credentials",
              desc: "All account credentials and license keys are encrypted at rest with AES-256-GCM.",
            },
            {
              icon: KeyRound,
              title: "Self-Service Replacements",
              desc: "Manage your inventory, request replacements when needed, and track every order.",
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] p-6 shadow-xl shadow-black/30"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]">
                <item.icon className="h-5 w-5" />
              </div>
              <h2 className="mt-4 text-lg font-semibold">{item.title}</h2>
              <p className="mt-2 text-sm text-[#A5B5A9]">{item.desc}</p>
            </div>
          ))}
        </div>
      </main>

      <footer className="border-t border-white/10 py-6 text-center text-xs text-[#A5B5A9]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-6 px-4">
          <span>{settings.site_name}</span>
          <Link href="/terms" className="hover:text-white">
            Terms &amp; Conditions
          </Link>
          <Link href="/privacy" className="hover:text-white">
            Privacy Policy
          </Link>
          <a href={`mailto:${settings.support_email}`} className="hover:text-white">
            {settings.support_email}
          </a>
        </div>
      </footer>
    </div>
  );
}
