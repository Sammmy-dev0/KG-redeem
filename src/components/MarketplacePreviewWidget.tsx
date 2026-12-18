"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

export default function MarketplacePreviewWidget() {
  const [products, setProducts] = useState<any[] | null>(null);

  useEffect(() => {
    fetch("/api/products", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setProducts((d?.products ?? []).slice(0, 6)))
      .catch(() => setProducts([]));
  }, []);

  if (products === null) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-44 animate-pulse rounded-3xl bg-white/5" />
        ))}
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="rounded-3xl border border-white/10 bg-white/5 p-6 text-center text-sm text-[#A5B5A9]">
        No products currently listed. Add products in the Admin Panel.
      </div>
    );
  }

  return (
    <div className="grid gap-4 text-left sm:grid-cols-2 lg:grid-cols-3">
      {products.map((p) => (
        <div
          key={p.id}
          className="frutiger-box flex flex-col rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] p-5 shadow-xl shadow-black/30"
        >
          <div aria-hidden="true" className="frutiger-layer frutiger-top-glow" />
          <div aria-hidden="true" className="frutiger-layer frutiger-bottom-glow" />
          <div className="flex items-center gap-3">
            {p.logo_url ? (
              <img src={p.logo_url} alt="" className="h-11 w-11 rounded-xl object-cover" />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--vault-accent)]/15 text-lg font-bold text-[var(--vault-accent)]">
                {p.name[0]}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate font-semibold text-white">{p.name}</p>
              <p className="text-xs text-[#A5B5A9]">{p.category || "Digital Product"}</p>
            </div>
          </div>
          <p className="mt-3 flex-1 text-sm text-[#A5B5A9]">{p.description}</p>
          <div className="mt-4 flex items-center justify-between gap-2 text-xs">
            <span
              className={`rounded-full px-2.5 py-1 ${
                p.in_stock ? "bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]" : "bg-red-500/15 text-red-300"
              }`}
            >
              {p.in_stock ? "In stock" : "Out of stock"}
            </span>
            <Link
              href="/login"
              className="rounded-xl bg-[var(--vault-accent)] px-3.5 py-1.5 font-semibold text-[#071B10] transition hover:brightness-110"
            >
              Redeem
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
