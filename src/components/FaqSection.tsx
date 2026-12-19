"use client";

import { useState } from "react";
import { ChevronDown, HelpCircle } from "lucide-react";

const FAQ_ITEMS = [
  {
    q: "How does it work?",
    a: "Paste your activation key and click Redeem. Account email and password will be available in the My Inventory section.",
  },
  {
    q: "What if no accounts are available?",
    a: "Don't worry! Your activation key will remain valid. If accounts are temporarily out of stock, simply try again later. We're regularly restocking accounts.",
  },
  {
    q: "How long does an account last?",
    a: "Account validity usually ranges from 1–2 weeks to one month.",
  },
  {
    q: "My account stopped working.",
    a: "No worries! We provide automatic replacements. If your account stops working, we'll get a new account for you instantly without requiring another purchase.",
  },
] as const;

export default function FaqSection() {
  const [openIdx, setOpenIdx] = useState<number | null>(null);

  return (
    <section id="faq" className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">Support</p>
          <h2 className="mt-1 flex items-center gap-2.5 text-2xl font-bold text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/10 text-emerald-400">
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>Frequently Asked Questions</span>
          </h2>
        </div>
      </div>

      <div className="space-y-3">
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIdx === idx;
          const panelId = `faq-panel-${idx}`;
          const btnId = `faq-btn-${idx}`;

          return (
            <div
              key={item.q}
              className={`rounded-2xl border bg-gradient-to-b from-[#131318] to-[#0a0a0d] transition-colors duration-300 ${
                isOpen
                  ? "border-emerald-400/35 shadow-lg shadow-black/40"
                  : "border-white/10 hover:border-white/20"
              }`}
            >
              <button
                id={btnId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenIdx((cur) => (cur === idx ? null : idx))}
                className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left"
              >
                <span className="text-sm font-semibold text-white sm:text-base">{item.q}</span>
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-all duration-300 ${
                    isOpen
                      ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-400"
                      : "border-white/10 bg-white/5 text-zinc-400"
                  }`}
                >
                  <ChevronDown
                    className={`h-4 w-4 transition-transform duration-300 ${isOpen ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </span>
              </button>

              <div
                id={panelId}
                role="region"
                aria-labelledby={btnId}
                className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                  isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                }`}
              >
                <div className="overflow-hidden">
                  <p className="border-t border-white/5 px-5 pb-4 pt-3 text-sm leading-relaxed text-zinc-400">
                    {item.a}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
