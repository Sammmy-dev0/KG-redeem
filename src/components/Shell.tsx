"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  Home,
  KeyRound,
  Package,
  ShoppingBag,
  ReceiptText,
  Settings,
  LifeBuoy,
  LogOut,
  Menu,
  X,
  Wrench,
  ShieldCheck,
  Gift,
} from "lucide-react";
import type { SiteSettings } from "@/lib/settings";
import { formatCustomerTimestamp, getLocalTzAbbreviation } from "@/lib/timeDisplay";

const LINKS = [
  { href: "/dashboard", label: "Dashboard", icon: Home },
  { href: "/dashboard/inventory", label: "My Inventory", icon: Package },
  { href: "/dashboard/marketplace", label: "Available Products", icon: ShoppingBag },
  { href: "/dashboard/giveaways", label: "Giveaways", icon: Gift },
  { href: "/dashboard/orders", label: "Order History", icon: ReceiptText },
  { href: "/dashboard/settings", label: "Account Settings", icon: Settings },
  { href: "/dashboard/support", label: "Support Center", icon: LifeBuoy },
] as const;

type Notif = { id: string; title: string; body: string | null; read_at: string | null; created_at: string };

export default function Shell({
  username,
  settings,
  children,
}: {
  username: string;
  settings: SiteSettings;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const router = useRouter();
  const [n, setN] = useState<{ items: Notif[]; unread: number } | null>(null);
  const [showBell, setShowBell] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const lastRefreshAt = useRef(0);

  const refreshSession = useCallback(() => {
    const now = Date.now();
    if (now - lastRefreshAt.current < 30 * 60 * 1000) return;
    lastRefreshAt.current = now;
    fetch("/api/auth/refresh", { method: "POST", cache: "no-store" })
      .then((r) => {
        if (r.status === 401) {
          router.push("/login");
          router.refresh();
        }
      })
      .catch(() => {});
  }, [router]);

  const load = useCallback(() => {
    fetch("/api/notifications", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setN(d))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
    refreshSession();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 60_000);
    const onFocus = () => {
      load();
      refreshSession();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        load();
        refreshSession();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load, refreshSession]);

  async function toggleBell() {
    const next = !showBell;
    setShowBell(next);
    if (next && n?.unread) {
      await fetch("/api/notifications", { method: "POST" });
      load();
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  if (settings.maintenance_mode) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--vault-bg)] px-4 text-center text-[#F5F7F5]">
        <div className="max-w-md rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] p-8 shadow-2xl">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]">
            <Wrench className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-2xl font-semibold">Scheduled Maintenance</h1>
          <p className="mt-2 text-sm text-[#A5B5A9]">
            {settings.site_name} is undergoing scheduled maintenance and will be back shortly.
          </p>
          <p className="mt-4 text-xs text-[#A5B5A9]">Need urgent help? Contact {settings.support_email}</p>
          <button
            onClick={logout}
            className="mt-6 rounded-xl border border-white/15 px-5 py-2.5 text-sm hover:bg-white/5"
          >
            Log out
          </button>
        </div>
      </div>
    );
  }

  const navList = (onPick?: () => void) => (
    <nav className="kg-dashboard-nav space-y-1">
      {LINKS.map((item, idx) => {
        const active = path === item.href;
        const Icon = item.icon;
        return (
          <div key={item.href}>
            {(idx === 3 || idx === 5) && (
              <div className="kg-dashboard-nav-divider my-2.5 h-px bg-white/10" aria-hidden="true" />
            )}
            <Link
              href={item.href}
              onClick={onPick}
              className={`kg-dashboard-nav-item relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition ${
                active
                  ? "kg-dashboard-nav-active bg-[var(--vault-card)] font-medium text-[var(--vault-accent)] shadow-inner"
                  : "text-[#A5B5A9] hover:bg-white/5 hover:text-white"
              }`}
            >
              <span className="kg-dashboard-nav-indicator" aria-hidden="true" />
              <span className="kg-dashboard-icon-wrap flex h-7 w-7 shrink-0 items-center justify-center rounded-full">
                <Icon className="h-4 w-4 shrink-0" />
              </span>
              <span className="truncate">{item.label}</span>
            </Link>
          </div>
        );
      })}
      <div className="kg-dashboard-nav-divider my-2.5 h-px bg-white/10" aria-hidden="true" />
      <Link
        href="/admin"
        onClick={onPick}
        className="kg-dashboard-nav-item relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm text-[#A5B5A9] transition hover:bg-white/5 hover:text-white"
      >
        <span className="kg-dashboard-icon-wrap flex h-7 w-7 shrink-0 items-center justify-center rounded-full">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--vault-accent)]" />
        </span>
        <span className="truncate">Admin Panel</span>
      </Link>
    </nav>
  );

  return (
    <div className="kg-dashboard-shell min-h-screen bg-gradient-to-b from-[var(--vault-bg)] via-[var(--vault-secondary)]/40 to-[var(--vault-bg)] text-[#F5F7F5] lg:flex">
      {/* Desktop Sidebar */}
      <aside className="kg-dashboard-sidebar hidden w-64 shrink-0 flex-col border-r border-white/10 bg-[var(--vault-secondary)]/80 p-5 lg:flex">
        <Link href="/dashboard" className="mb-6 flex items-center gap-3 px-2">
          {settings.logo_url ? (
            <img src={settings.logo_url} alt={settings.site_name} className="h-9 w-9 rounded-xl object-cover" />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]">
              <KeyRound className="h-5 w-5" />
            </div>
          )}
          <span className="truncate text-xl font-bold tracking-tight text-[var(--vault-accent)]">
            {settings.site_name}
          </span>
        </Link>

        {navList()}

        <div className="mt-auto space-y-3 border-t border-white/10 pt-4">
          <Link
            href="/dashboard/redeem"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--vault-accent)] px-4 py-2.5 text-sm font-semibold text-[#071B10] transition hover:brightness-110"
          >
            <KeyRound className="h-4 w-4" /> Quick Redeem
          </Link>
          <div className="flex items-center justify-between px-1 text-xs text-[#A5B5A9]">
            <span className="truncate font-medium text-white">{username}</span>
            <button onClick={logout} className="inline-flex items-center gap-1 hover:text-white">
              <LogOut className="h-3.5 w-3.5" /> Log out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {settings.banner_text && (
          <div className="border-b border-[var(--vault-accent)]/20 bg-[var(--vault-accent)]/10 px-4 py-2 text-center text-xs font-medium text-[var(--vault-accent)]">
            {settings.banner_text}
          </div>
        )}

        <header className="kg-dashboard-header relative flex items-center justify-between gap-3 border-b border-white/10 bg-[var(--vault-secondary)]/60 px-4 py-3.5 backdrop-blur sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3 lg:hidden">
            <button
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="shrink-0 rounded-lg border border-white/15 p-2 text-[#A5B5A9] hover:text-white"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link
              href="/dashboard"
              className="flex min-w-0 items-center gap-2.5 whitespace-nowrap text-lg font-bold tracking-tight text-[var(--vault-accent)]"
            >
              {settings.logo_url && (
                <img src={settings.logo_url} alt={settings.site_name} className="h-7 w-7 shrink-0 rounded-lg object-cover" />
              )}
              <span className="truncate whitespace-nowrap">{settings.site_name}</span>
            </Link>
          </div>

          <div className="hidden text-sm text-[#A5B5A9] lg:block">
            Signed in as <span className="font-medium text-white">{username}</span>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <button
              onClick={toggleBell}
              aria-label="Notifications"
              className="relative flex h-10 items-center justify-center rounded-xl border border-white/15 px-3 text-sm text-[#A5B5A9] transition hover:bg-white/5 hover:text-white"
            >
              <span className="inline-flex items-center gap-1.5">
                <Bell className="h-4 w-4 shrink-0" />
                <span className="hidden lg:inline">Notifications</span>
              </span>
              {Boolean(n?.unread) && (
                <span className="ml-1.5 rounded-full bg-[var(--vault-accent)] px-1.5 py-0.5 text-[11px] font-bold text-[#071B10]">
                  {n?.unread}
                </span>
              )}
            </button>
          </div>

          {showBell && (
            <div className="absolute right-4 top-full z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/10 bg-[var(--vault-secondary)] p-2 shadow-2xl">
              <div className="flex items-center justify-between px-3 py-1.5 text-xs font-medium text-[#A5B5A9]">
                <span>Notifications ({getLocalTzAbbreviation()})</span>
                <button onClick={() => setShowBell(false)} className="hover:text-white">
                  Close
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto">
                {n?.items.length ? (
                  n.items.map((item) => {
                    const ts = formatCustomerTimestamp(item.created_at);
                    return (
                      <div key={item.id} className="rounded-xl px-3 py-2 text-sm hover:bg-white/5">
                        <p className="font-medium text-white">{item.title}</p>
                        {item.body && <p className="text-xs text-[#A5B5A9]">{item.body}</p>}
                        <p className="mt-0.5 text-[11px] text-[#A5B5A9]/70" title={ts.localFull}>
                          {ts.display}
                        </p>
                      </div>
                    );
                  })
                ) : (
                  <p className="px-3 py-4 text-sm text-[#A5B5A9]">No notifications yet.</p>
                )}
              </div>
            </div>
          )}
        </header>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div className="fixed inset-0 bg-black/70" onClick={() => setMobileOpen(false)} />
            <div className="kg-dashboard-drawer relative z-10 flex w-72 flex-col border-r border-white/10 bg-[var(--vault-secondary)] p-5">
              <div className="mb-6 flex items-center justify-between">
                <span className="text-xl font-bold text-[var(--vault-accent)]">{settings.site_name}</span>
                <button aria-label="Close menu" onClick={() => setMobileOpen(false)} className="p-1 text-[#A5B5A9]">
                  <X className="h-5 w-5" />
                </button>
              </div>
              {navList(() => setMobileOpen(false))}
              <button
                onClick={logout}
                className="mt-auto flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-sm text-[#A5B5A9] hover:text-white"
              >
                <LogOut className="h-4 w-4" /> Log out ({username})
              </button>
            </div>
          </div>
        )}

        <div className="min-w-0 flex-1 py-6">{children}</div>

        <footer className="border-t border-white/10 px-4 py-5 text-center text-xs text-[#A5B5A9]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-5">
            <span>{settings.site_name}</span>
            <Link href="/terms" className="hover:text-white">
              Terms &amp; Conditions
            </Link>
            <Link href="/privacy" className="hover:text-white">
              Privacy Policy
            </Link>
            <Link href="/admin" className="hover:text-white">
              Admin Panel
            </Link>
            <a href={`mailto:${settings.support_email}`} className="hover:text-white">
              Support: {settings.support_email}
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}
