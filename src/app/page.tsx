import Link from "next/link";
import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getAdmin } from "@/lib/admin";
import { getSiteSettings } from "@/lib/settings";
import { getDefaultHomeTree, getPageTree, listCustomNavLinks } from "@/lib/editor";
import PageRenderer from "@/components/PageRenderer";
import LandingMenu from "@/components/LandingMenu";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  const sp = await searchParams;
  const isPreviewReq = sp.preview === "1";
  const admin = isPreviewReq ? await getAdmin() : null;
  const useDraft = Boolean(isPreviewReq && admin);

  if (!useDraft) {
    const user = await getSessionUser();
    if (user) redirect("/dashboard");
  }

  const settings = await getSiteSettings();
  const tree = (await getPageTree("home", useDraft, settings)) ?? getDefaultHomeTree(settings.site_name, settings.description);
  const customLinks = await listCustomNavLinks();

  return (
    <div className="min-h-screen bg-gradient-to-b from-[var(--vault-bg)] via-[var(--vault-secondary)] to-[var(--vault-bg)] text-[#F5F7F5]">
      {useDraft && (
        <div className="bg-[#2d79f3] px-4 py-2 text-center text-xs font-semibold text-white">
          Preview Mode (Draft) — Only visible to administrators.{" "}
          <Link href="/admin" className="underline">
            Return to Visual Editor
          </Link>
        </div>
      )}

      {settings.banner_text && (
        <div className="border-b border-[var(--vault-accent)]/20 bg-[var(--vault-accent)]/10 px-4 py-2 text-center text-xs font-medium text-[var(--vault-accent)]">
          {settings.banner_text}
        </div>
      )}

      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-5 sm:px-6">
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

        {/* Mobile & Tablet (< 1024px): Animated Hamburger Menu */}
        <div className="lg:hidden">
          <LandingMenu customLinks={customLinks} />
        </div>

        {/* PC / Desktop (>= 1024px): Original inline navigation buttons */}
        <div className="hidden flex-wrap items-center gap-3 lg:flex">
          {customLinks.map((c) => (
            <Link key={c.page_key} href={c.slug} className="text-sm text-[#A5B5A9] transition hover:text-white">
              {c.title}
            </Link>
          ))}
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

      <main>
        <PageRenderer tree={tree} enhanceLandingBoxes />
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
          {customLinks.map((c) => (
            <Link key={c.page_key} href={c.slug} className="hover:text-white">
              {c.title}
            </Link>
          ))}
          <a href={`mailto:${settings.support_email}`} className="hover:text-white">
            {settings.support_email}
          </a>
        </div>
      </footer>
    </div>
  );
}
