"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Package, CheckCircle2, Bell, RefreshCw, ArrowRight, ShoppingBag } from "lucide-react";
import RedeemCard from "./RedeemCard";
import InventorySection from "./InventorySection";

type OverviewData = {
  totalRedeemed: number;
  activeProducts: number;
  unreadNotifications: number;
  remainingChanges: number;
  dailyLimit: number;
  recentTransactions: { id: string; created_at: string; delivery_status: string; product_name: string }[];
};

const card =
  "rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] shadow-xl shadow-black/30";

export default function DashboardOverview({ siteName }: { siteName: string }) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const load = useCallback(() => {
    fetch("/api/overview", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setData(d))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  return (
    <main className="mx-auto max-w-6xl space-y-12 px-4 pb-20 sm:px-6">
      {/* Hero + Central Redeem Card */}
      <section className="pt-4 text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--vault-accent)]">{siteName}</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-6xl">Your Key. Your Access.</h1>
        <p className="mx-auto mt-3 max-w-xl text-sm text-[#A5B5A9] sm:text-base">
          Redeem your activation key and access your digital products in seconds.
        </p>

        <div className="mx-auto mt-8 max-w-2xl">
          <RedeemCard onRedeemed={() => setRefreshTick((t) => t + 1)} />
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <a
            href="#inventory"
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[var(--vault-card)]/60 px-5 py-2.5 text-sm font-medium transition hover:bg-[var(--vault-card)]"
          >
            <Package className="h-4 w-4 text-[var(--vault-accent)]" /> View My Inventory
          </a>
          <Link
            href="/dashboard/marketplace"
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[var(--vault-card)]/60 px-5 py-2.5 text-sm font-medium transition hover:bg-[var(--vault-card)]"
          >
            <ShoppingBag className="h-4 w-4 text-[var(--vault-accent)]" /> Explore Products
          </Link>
        </div>
      </section>

      {/* Summary Stats */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "Total Redeemed", val: data?.totalRedeemed ?? "—", icon: Package },
          { label: "Active Products", val: data?.activeProducts ?? "—", icon: CheckCircle2 },
          {
            label: "Daily Changes Left",
            val: data ? `${data.remainingChanges}/${data.dailyLimit}` : "—",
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
          </div>
        ))}
      </section>

      {/* Recent Transactions */}
      <section className={`${card} p-6`}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Recent Transactions</h2>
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
            {data.recentTransactions.map((tx) => (
              <div key={tx.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="font-medium text-white">{tx.product_name}</span>
                <div className="flex items-center gap-3 text-xs">
                  <span className="rounded-full bg-[var(--vault-accent)]/15 px-2.5 py-0.5 capitalize text-[var(--vault-accent)]">
                    {tx.delivery_status}
                  </span>
                  <span className="text-[#A5B5A9]">{new Date(tx.created_at).toLocaleString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* My Inventory */}
      <InventorySection refreshSignal={refreshTick} />
    </main>
  );
}
