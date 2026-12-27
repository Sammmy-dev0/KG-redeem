"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { PublicProductItem } from "@/lib/products";

export default function MarketplacePreviewWidget({
  initialProducts,
}: {
  initialProducts?: PublicProductItem[];
}) {
  const [products, setProducts] = useState<PublicProductItem[] | null>(
    initialProducts ? initialProducts.slice(0, 6) : null
  );

  useEffect(() => {
    if (initialProducts !== undefined) return;
    fetch("/api/products")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setProducts((d?.products ?? []).slice(0, 6)))
      .catch(() => setProducts([]));
  }, [initialProducts]);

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
          className="frutiger-box flex flex-col rounded-3xl border border-white/10 bg-gradient-to-b from-[#131318] to-[#0a0a0d] p-5 shadow-xl shadow-black/40"
        >
          <div aria-hidden="true" className="frutiger-layer frutiger-top-glow" />
          <div aria-hidden="true" className="frutiger-layer frutiger-bottom-glow" />
          <div className="flex items-center gap-3">
            {p.logo_url ? (
              <img src={p.logo_url} alt="" className="halftone-develop-img h-11 w-11 rounded-xl object-cover" />
            ) : (
              <div className="halftone-develop-img flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-lg font-bold text-white">
                {p.name[0]}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate font-semibold text-white">{p.name}</p>
              <p className="text-xs text-zinc-400">{p.category || "Digital Product"}</p>
            </div>
          </div>
          <p className="mt-3 flex-1 text-sm text-zinc-400">{p.description}</p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span
              className={`rounded-full border px-2.5 py-1 font-medium ${
                p.in_stock
                  ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-400"
                  : "border-red-400/25 bg-red-500/10 text-red-300"
              }`}
            >
              {p.in_stock ? "In stock" : "Out of stock"}
            </span>
            <div className="relative z-10 flex items-center gap-2">
              {p.purchase_url &&
                (p.purchase_url.startsWith("/") ? (
                  <Link
                    href={p.purchase_url}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-1.5 font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
                  >
                    Buy Key ↗
                  </Link>
                ) : (
                  <a
                    href={p.purchase_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-1.5 font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
                  >
                    Buy Key ↗
                  </a>
                ))}
              <Link
                href="/signup"
                className="rounded-full bg-white px-4 py-1.5 font-semibold text-black transition hover:bg-zinc-200"
              >
                Redeem
              </Link>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
