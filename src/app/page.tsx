import Link from "next/link";
import { redirect } from "next/navigation";
import { KeyRound, Lock, Zap } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getAdmin } from "@/lib/admin";
import { pool } from "@/lib/db";
import { getSiteSettings, normalizeSiteTheme } from "@/lib/settings";
import { getDefaultHomeTree, getPageTree, listCustomNavLinks } from "@/lib/editor";
import PageRenderer from "@/components/PageRenderer";
import LandingMenu from "@/components/LandingMenu";
import MarketplacePreviewWidget from "@/components/MarketplacePreviewWidget";
import FaqSection from "@/components/FaqSection";
import {
  HalftoneHeroStage,
  HalftoneLedTicker,
  PrimeBestSellerShowcase,
  PrimeFeatureIllustration,
} from "@/components/LandingThemeExtras";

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
  const activeTheme = normalizeSiteTheme(settings.theme);
  const customLinks = await listCustomNavLinks();
  const draftTree = useDraft
    ? (await getPageTree("home", true, settings)) ?? getDefaultHomeTree(settings.site_name, settings.description)
    : null;

  const bestSellerProduct =
    activeTheme === "prime" && !useDraft
      ? await pool
          .query(
            `SELECT p.id, p.name, p.category, p.description, p.logo_url, p.purchase_url,
                    (p.available AND EXISTS (
                      SELECT 1 FROM inventory i
                       WHERE i.product_id = p.id AND i.status = 'available' AND (i.expires_at IS NULL OR i.expires_at > now())
                    )) AS in_stock,
                    (SELECT count(*)::int FROM orders o WHERE o.product_id = p.id) AS orders_count
               FROM products p
              WHERE p.visible = true
              ORDER BY orders_count DESC, p.created_at DESC
              LIMIT 1`
          )
          .then((r) => (r.rows[0] ? {
            id: String(r.rows[0].id),
            name: String(r.rows[0].name),
            category: r.rows[0].category ? String(r.rows[0].category) : null,
            description: r.rows[0].description ? String(r.rows[0].description) : null,
            logo_url: r.rows[0].logo_url ? String(r.rows[0].logo_url) : null,
            purchase_url: r.rows[0].purchase_url ? String(r.rows[0].purchase_url) : null,
            in_stock: Boolean(r.rows[0].in_stock),
          } : null))
          .catch(() => null)
      : null;

  return (
    <div className="kg-landing-root min-h-screen bg-[#040406] text-white selection:bg-white selection:text-black">
      {useDraft && (
        <div className="bg-[#2d79f3] px-4 py-2 text-center text-xs font-semibold text-white">
          Preview Mode (Draft) — Only visible to administrators.{" "}
          <Link href="/admin" className="underline">
            Return to Visual Editor
          </Link>
        </div>
      )}

      {settings.banner_text && (
        <div className="border-b border-white/10 bg-white/5 px-4 py-2 text-center text-xs font-medium text-zinc-200">
          {settings.banner_text}
        </div>
      )}

      {/* Header Navigation (Landing page: clean site title without logo mark, no Admin Panel link) */}
      <header className="kg-landing-header relative z-30 mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <div className="flex items-center gap-4">
          <Link href="/" className="kg-landing-brand inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-white">
            <span className="kg-brand-dot hidden h-2 w-2 rounded-full bg-[var(--vault-accent)]" aria-hidden="true" />
            <span className="kg-prime-brand-mark hidden h-7 w-7 items-center justify-center rounded-lg border border-sky-300/30 bg-sky-400/15 text-xs font-extrabold text-sky-300" aria-hidden="true">
              ◆
            </span>
            <span>{settings.site_name}</span>
          </Link>
          <span className="kg-nav-divider hidden h-5 w-px bg-white/15 lg:block" aria-hidden="true" />
        </div>

        {/* Mobile & Tablet (< 1024px): Animated Hamburger Menu */}
        <div className="kg-landing-mobile flex items-center gap-2 lg:hidden">
          <Link
            href="/signup"
            className="kg-mobile-cta hidden rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#050b1a] shadow-sm transition hover:bg-sky-50"
          >
            Get Started
          </Link>
          <LandingMenu customLinks={customLinks} showAdmin={false} />
        </div>

        {/* PC / Desktop (>= 1024px): Cool Theme-Aware Navbar */}
        <nav className="kg-landing-nav hidden items-center gap-2 text-sm lg:flex">
          <a href="#features" className="kg-nav-extra-link hidden px-3 py-1.5 text-slate-300 transition hover:text-white">
            Features
          </a>
          <a href="#catalog" className="kg-nav-extra-link hidden px-3 py-1.5 text-slate-300 transition hover:text-white">
            Catalog
          </a>
          <a href="#faq" className="kg-nav-extra-link hidden px-3 py-1.5 text-slate-300 transition hover:text-white">
            FAQ
          </a>
          {customLinks.map((c) => (
            <Link key={c.page_key} href={c.slug} className="kg-nav-link px-3 py-1.5 text-zinc-400 transition hover:text-white">
              {c.title}
            </Link>
          ))}
          <Link href="/login" className="kg-nav-login px-3.5 py-1.5 font-medium text-zinc-200 transition hover:text-white">
            Log in
          </Link>
          <Link
            href="/signup"
            className="kg-nav-cta rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-black transition hover:bg-zinc-200"
          >
            Get Started
          </Link>
        </nav>
      </header>

      {activeTheme === "halftone" && (
        <HalftoneLedTicker siteName={settings.site_name} bannerText={settings.banner_text} />
      )}

      <main>
        {useDraft && draftTree ? (
          <PageRenderer tree={draftTree} enhanceLandingBoxes />
        ) : (
          <>
            {/* Hero Section (Theme-adaptive stage) */}
            <section className="relative overflow-hidden border-b border-white/10">
              {activeTheme !== "halftone" && activeTheme !== "prime" && (
                /* Tilted Dark UI Graphic Backdrop (in background on both Mobile & Desktop) */
                <div
                  aria-hidden="true"
                  className="hero-stage pointer-events-none absolute inset-0 overflow-hidden opacity-85 sm:opacity-100"
                >
                  <div className="relative mx-auto h-full max-w-6xl">
                    <div className="hero-tilt-ui absolute -right-28 top-16 w-[460px] max-w-none select-none sm:left-[38%] sm:right-auto sm:top-20 sm:w-[780px] lg:left-[40%] lg:top-24 lg:w-[860px]">
                      <div className="mb-4 ml-12 flex w-fit items-center gap-4 rounded-2xl border border-white/25 bg-[#1b1b24]/95 px-4 py-2.5 text-xs font-medium text-zinc-200 shadow-2xl sm:mb-6 sm:ml-24 sm:gap-7 sm:px-7 sm:py-4 sm:text-base">
                        <span className="flex items-center gap-2 text-white">
                          <span className="flex h-5 w-5 items-center justify-center rounded-md bg-white/20 text-[10px] sm:h-7 sm:w-7 sm:text-xs">
                            ▶
                          </span>
                          Redeem
                        </span>
                        <span className="flex items-center gap-2 text-zinc-300">
                          <span className="flex h-5 w-5 items-center justify-center rounded-md bg-white/15 text-[10px] sm:h-7 sm:w-7 sm:text-xs">
                            ⊞
                          </span>
                          Inventory
                        </span>
                        <span className="flex items-center gap-2 text-zinc-300">
                          <span className="flex h-5 w-5 items-center justify-center rounded-md bg-white/15 text-[10px] sm:h-7 sm:w-7 sm:text-xs">
                            ◈
                          </span>
                          Delivery
                        </span>
                      </div>

                      <div className="ml-8 rounded-3xl border border-white/25 bg-gradient-to-br from-[#1f1f29]/95 to-[#111117]/95 p-4 shadow-2xl sm:ml-10 sm:p-7">
                        <div className="inline-flex rounded-xl border border-white/15 bg-black/55 p-1 text-xs sm:text-base">
                          <span className="rounded-lg bg-white/20 px-3.5 py-1.5 font-medium text-white shadow sm:px-6 sm:py-2.5">
                            Deliverables
                          </span>
                          <span className="px-3.5 py-1.5 text-zinc-400 sm:px-6 sm:py-2.5">Inventory</span>
                        </div>

                        <div className="mt-4 grid grid-cols-2 gap-3 sm:mt-6 sm:gap-4">
                          <div className="rounded-2xl border border-white/15 bg-black/50 p-3 sm:p-5">
                            <p className="text-[11px] text-zinc-400 sm:text-xs">Activation Key</p>
                            <p className="mt-1 truncate font-mono text-[11px] tracking-wider text-zinc-100 sm:mt-2 sm:text-base sm:tracking-widest">
                              XXXX-XXXX-XXXX-XXXX
                            </p>
                          </div>
                          <div className="rounded-2xl border border-white/15 bg-black/50 p-3 sm:p-5">
                            <p className="text-[11px] text-zinc-400 sm:text-xs">Instant Delivery</p>
                            <p className="mt-1 text-xs font-medium text-emerald-400 sm:mt-2 sm:text-base">
                              ● Active · 1.2s
                            </p>
                          </div>
                        </div>

                        <div className="mt-4 hidden rounded-2xl border border-white/15 bg-black/45 p-4 text-sm text-zinc-400 sm:block">
                          Encrypted Access Credentials · Self-Service Replacement Ready
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="hero-vignette absolute inset-0" />
                </div>
              )}

              {/* Hero Foreground Content */}
              <div
                className={`relative z-10 mx-auto max-w-6xl px-5 sm:px-8 ${
                  activeTheme === "halftone" || activeTheme === "prime"
                    ? "grid grid-cols-1 items-center gap-10 py-14 sm:py-20 lg:grid-cols-12 lg:py-24"
                    : "pb-20 pt-12 sm:py-28 lg:py-36"
                }`}
              >
                <div
                  className={
                    activeTheme === "halftone" || activeTheme === "prime"
                      ? "space-y-5 sm:space-y-6 lg:col-span-6"
                      : "max-w-xl space-y-5 sm:space-y-6"
                  }
                >
                  <div className="inline-flex items-center gap-2.5 text-xs sm:text-sm">
                    <span className="kg-hero-badge rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                      NEW
                    </span>
                    <span className="text-zinc-300">Instant automated delivery is live.</span>
                  </div>

                  <h1 className="kg-hero-title text-4xl font-bold tracking-tight text-white sm:text-6xl lg:text-[68px] lg:leading-[1.03]">
                    Your Key.
                    <br />
                    Your Access.
                  </h1>

                  <p className="max-w-md text-sm leading-relaxed text-zinc-400 sm:text-lg">
                    Redeem your activation key and
                    <br />
                    access products in seconds.
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Link
                      href="/signup"
                      className="kg-hero-cta inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-black shadow-lg shadow-white/10 transition hover:bg-zinc-200 active:scale-[0.98]"
                    >
                      Redeem a Key <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </div>

                {activeTheme === "halftone" && (
                  <div className="lg:col-span-6">
                    <HalftoneHeroStage siteName={settings.site_name} />
                  </div>
                )}

                {activeTheme === "prime" && (
                  <div className="hidden lg:block lg:col-span-6">
                    <PrimeBestSellerShowcase product={bestSellerProduct} siteName={settings.site_name} />
                  </div>
                )}
              </div>
            </section>

            {/* Feature Cards (Hover-only Frutiger shimmer) */}
            <section id="features" className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
              <div className="grid gap-5 md:grid-cols-3">
                <div className="frutiger-box rounded-3xl border border-white/10 bg-gradient-to-b from-[#131318] to-[#0a0a0d] p-6">
                  <div aria-hidden="true" className="frutiger-layer frutiger-top-glow" />
                  <div aria-hidden="true" className="frutiger-layer frutiger-bottom-glow" />
                  <div className="space-y-3">
                    {activeTheme === "prime" ? (
                      <PrimeFeatureIllustration kind="deliver" />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/10 text-emerald-400">
                        <Zap className="h-5 w-5" />
                      </div>
                    )}
                    <h2 className="text-lg font-semibold text-white">Fast</h2>
                    <p className="text-sm leading-relaxed text-zinc-400">
                      Redeem and get an account in seconds. 16-character key and deliver your product immediately.
                    </p>
                  </div>
                </div>

                <div className="frutiger-box rounded-3xl border border-white/10 bg-gradient-to-b from-[#131318] to-[#0a0a0d] p-6">
                  <div aria-hidden="true" className="frutiger-layer frutiger-top-glow" />
                  <div aria-hidden="true" className="frutiger-layer frutiger-bottom-glow" />
                  <div className="space-y-3">
                    {activeTheme === "prime" ? (
                      <PrimeFeatureIllustration kind="shield" />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/10 text-emerald-400">
                        <Lock className="h-5 w-5" />
                      </div>
                    )}
                    <h2 className="text-lg font-semibold text-white">Auto-replace</h2>
                    <p className="text-sm leading-relaxed text-zinc-400">
                      If an account stops working, get new account immediately
                    </p>
                  </div>
                </div>

                <div className="frutiger-box rounded-3xl border border-white/10 bg-gradient-to-b from-[#131318] to-[#0a0a0d] p-6">
                  <div aria-hidden="true" className="frutiger-layer frutiger-top-glow" />
                  <div aria-hidden="true" className="frutiger-layer frutiger-bottom-glow" />
                  <div className="space-y-3">
                    {activeTheme === "prime" ? (
                      <PrimeFeatureIllustration kind="history" />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/10 text-emerald-400">
                        <KeyRound className="h-5 w-5" />
                      </div>
                    )}
                    <h2 className="text-lg font-semibold text-white">Self-Service Replacements</h2>
                    <p className="text-sm leading-relaxed text-zinc-400">
                      Manage your products inventory, request replacements when needed, deliver your product immediately.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Available Products */}
            <section id="catalog" className="mx-auto max-w-6xl px-5 pb-14 sm:px-8 sm:pb-16">
              <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">Catalog</p>
                  <h2 className="mt-1 text-2xl font-bold text-white">Available products</h2>
                </div>
                <Link href="/signup" className="text-xs font-medium text-zinc-400 transition hover:text-white">
                  Sign up to redeem →
                </Link>
              </div>
              <MarketplacePreviewWidget />
            </section>

            {/* Frequently Asked Questions */}
            <FaqSection />
          </>
        )}
      </main>

      <footer className="border-t border-white/10 py-6 text-center text-xs text-zinc-500">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-6 px-4">
          <span className="text-zinc-300">{settings.site_name}</span>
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
