"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Activity, Package, CheckCircle2, Bell, RefreshCw, ArrowRight } from "lucide-react";
import type { EditorNode } from "@/lib/editor";
import {
  formatCustomerTimestamp,
  formatResetLabel,
  getClientTimeZone,
  getLocalTzAbbreviation,
} from "@/lib/timeDisplay";
import PageRenderer from "./PageRenderer";

type OverviewAccount = {
  product_id: string;
  name: string;
  category: string | null;
  logo_url: string | null;
  count: number;
  active_count: number;
};

type OverviewData = {
  totalRedeemed: number;
  activeProducts: number;
  unreadNotifications: number;
  remainingChanges: number;
  dailyLimit: number;
  resetsAt?: string;
  timezone?: string;
  recentTransactions: { id: string; created_at: string; delivery_status: string; product_name: string }[];
  accounts?: OverviewAccount[];
};

const card =
  "rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] shadow-xl shadow-black/30";

export default function DashboardOverview({
  heroTree,
  isPreview = false,
}: {
  heroTree: EditorNode[];
  isPreview?: boolean;
}) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const load = useCallback(() => {
    const tz = getClientTimeZone();
    fetch(`/api/overview?tz=${encodeURIComponent(tz)}`, {
      cache: "no-store",
      headers: { "x-timezone": tz },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setData(d))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  useEffect(() => {
    if (!data?.resetsAt) return;
    const ms = new Date(data.resetsAt).getTime() - Date.now() + 1000;
    if (ms <= 0 || ms > 86_500_000) return;
    const id = setTimeout(() => load(), ms);
    return () => clearTimeout(id);
  }, [data?.resetsAt, load]);

  return (
    <main className="mx-auto max-w-6xl space-y-12 px-4 pb-20 sm:px-6">
      {isPreview && (
        <div className="rounded-xl bg-[#2d79f3] px-4 py-2 text-center text-xs font-semibold text-white">
          Preview Mode (Draft) —{" "}
          <Link href="/admin" className="underline">
            Return to Visual Editor
          </Link>
        </div>
      )}

      {/* Customizable Hero + Central Redeem Card */}
      <PageRenderer tree={heroTree} onRedeemed={() => setRefreshTick((t) => t + 1)} />

      {/* Summary Stats */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "Total Redeemed", val: data?.totalRedeemed ?? "—", icon: Package },
          { label: "Active Products", val: data?.activeProducts ?? "—", icon: CheckCircle2 },
          {
            label: "Daily Changes Left",
            val: data ? `${data.remainingChanges}/${data.dailyLimit}` : "—",
            sub: data ? formatResetLabel(data.resetsAt) : undefined,
            icon: RefreshCw,
          },
          { label: "Unread Alerts", val: data?.unreadNotifications ?? "—", icon: Bell },
        ].map((tile) => (
          <div key={tile.label} className={`${card} p-5`}>
            <div className="flex items-center justify-between text-[#A5B5A9]">
              <span className="text-xs font-medium">{tile.label}</span>
              <tile.icon className="h-4 w-4 text-[var(--vault-accent)]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[var(--vault-accent)]">{tile.val}</p>
            {"sub" in tile && tile.sub && <p className="mt-1 text-[11px] text-[#A5B5A9]">{tile.sub}</p>}
          </div>
        ))}
      </section>

      {/* Your accounts */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2.5 text-xl font-bold tracking-tight text-white">
            <Activity className="h-5 w-5 text-[var(--vault-accent)]" />
            Your accounts
          </h2>
          <Link
            href="/dashboard/inventory"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#A5B5A9] transition hover:text-[var(--vault-accent)]"
          >
            view all <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {data === null ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-44 animate-pulse rounded-2xl border border-white/10 bg-[var(--vault-card)]/60" />
            ))}
          </div>
        ) : !data.accounts?.length ? (
          <div className={`${card} p-8 text-center text-sm text-[#A5B5A9]`}>
            No accounts yet. Redeem a key above to unlock instant access.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.accounts.map((acc) => {
              const active = acc.active_count > 0;
              return (
                <Link
                  key={acc.product_id}
                  href="/dashboard/inventory"
                  className={`${card} group relative flex flex-col justify-between overflow-hidden rounded-2xl p-5 transition duration-200 hover:-translate-y-0.5 hover:border-[var(--vault-accent)]/45`}
                >
                  {/* Subtle top accent highlight */}
                  <span
                    className="pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-80 transition group-hover:opacity-100"
                    style={{
                      background: "linear-gradient(90deg, transparent, var(--vault-accent), transparent)",
                    }}
                  />

                  {/* Top Row: Framed Icon + Count Pill */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/15 bg-[var(--vault-bg)] p-1.5">
                      {acc.logo_url ? (
                        <img src={acc.logo_url} alt="" className="h-full w-full rounded-lg object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center rounded-lg bg-[var(--vault-accent)]/15 text-sm font-extrabold text-[var(--vault-accent)]">
                          {acc.name[0]}
                        </div>
                      )}
                    </div>
                    <span className="rounded-full bg-[var(--vault-accent)]/15 px-2.5 py-0.5 text-xs font-semibold text-[var(--vault-accent)]">
                      ×{acc.count}
                    </span>
                  </div>

                  {/* Middle Row: Product Title + Dot Indicator */}
                  <div className="mt-4">
                    <h3 className="truncate text-base font-bold text-white transition group-hover:text-[var(--vault-accent)]">
                      {acc.name}
                    </h3>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-[#A5B5A9]">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          active ? "bg-[var(--vault-accent)]" : "bg-[#A5B5A9]/60"
                        }`}
                      />
                      <span>{acc.category || (active ? "active" : "inactive")}</span>
                    </p>
                  </div>

                  {/* Bottom Hairline + VIEW Footer */}
                  <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs">
                    <span className="font-medium uppercase tracking-[0.14em] text-[#A5B5A9] transition group-hover:text-white">
                      VIEW
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[var(--vault-accent)] transition-transform group-hover:translate-x-1" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Transactions */}
      <section className={`${card} p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Recent Transactions</h2>
            {data && (
              <p className="text-[11px] text-[#A5B5A9]">
                Times shown in your local time ({getLocalTzAbbreviation()})
              </p>
            )}
          </div>
          <Link href="/dashboard/orders" className="inline-flex items-center gap-1 text-xs text-[var(--vault-accent)] hover:underline">
            All orders <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {data === null ? (
          <div className="mt-4 h-20 animate-pulse rounded-2xl bg-[var(--vault-bg)]" />
        ) : data.recentTransactions.length === 0 ? (
          <p className="mt-3 text-sm text-[#A5B5A9]">No transactions yet. Redeem your first key above.</p>
        ) : (
          <div className="mt-3 divide-y divide-white/5 text-sm">
            {data.recentTransactions.map((tx) => {
              const ts = formatCustomerTimestamp(tx.created_at);
              return (
                <div key={tx.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="font-medium text-white">{tx.product_name}</span>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="rounded-full bg-[var(--vault-accent)]/15 px-2.5 py-0.5 capitalize text-[var(--vault-accent)]">
                      {tx.delivery_status}
                    </span>
                    <span className="text-[#A5B5A9]" title={ts.localFull}>
                      {ts.display}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
