"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, ClipboardPaste, X, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";

const card =
  "rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] shadow-2xl shadow-black/40";

export default function RedeemCard({
  onRedeemed,
  showExplore = true,
}: {
  onRedeemed?: () => void;
  showExplore?: boolean;
}) {
  const [code, setCode] = useState("");
  useEffect(() => {
    if (typeof window === "undefined") return;
    const pre = new URLSearchParams(window.location.search).get("redeemKey");
    if (pre) setCode(pre.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40));
  }, []);
  const [state, setState] = useState<{ kind: "idle" | "loading" | "ok" | "err"; msg: string }>({
    kind: "idle",
    msg: "",
  });

  const clean = code.replace(/[\s-]/g, "");
  const valid = /^[A-Z0-9]{8,32}$/.test(clean);

  async function redeem() {
    if (!valid || state.kind === "loading") return;
    setState({ kind: "loading", msg: "Validating your key against inventory…" });
    const r = await fetch("/api/redeem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok) {
      setState({ kind: "ok", msg: `${d.productName} has been added to My Inventory.` });
      setCode("");
      onRedeemed?.();
    } else {
      setState({ kind: "err", msg: d.error ?? "Redemption failed. Try again." });
    }
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      setCode(text.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40));
      setState({ kind: "idle", msg: "" });
    } catch {
      setState({ kind: "err", msg: "Clipboard access was blocked. Paste using Ctrl+V or Cmd+V." });
    }
  }

  return (
    <div className={`${card} p-6 text-left sm:p-8`}>
      {state.kind === "ok" ? (
        <div className="py-6 text-center">
          <div className="animate-pop mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[var(--vault-accent)] text-[#071B10] shadow-lg">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <p className="mt-4 text-xl font-semibold text-white">Redemption successful</p>
          <p className="mt-1 text-sm text-[#A5B5A9]">{state.msg}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/dashboard/inventory"
              className="rounded-xl bg-[var(--vault-accent)] px-5 py-2.5 text-sm font-semibold text-[#071B10] transition hover:brightness-110"
            >
              View My Inventory
            </Link>
            <button
              type="button"
              onClick={() => setState({ kind: "idle", msg: "" })}
              className="rounded-xl border border-white/15 px-5 py-2.5 text-sm transition hover:bg-white/5"
            >
              Redeem another key
            </button>
          </div>
        </div>
      ) : (
        <>
          <div
            className={`flex items-center gap-3 rounded-2xl border bg-[var(--vault-bg)] px-4 py-3.5 transition ${
              state.kind === "loading"
                ? "animate-pulse-ring border-[var(--vault-accent)]"
                : "border-white/10 focus-within:border-[var(--vault-accent)] focus-within:ring-2 focus-within:ring-[var(--vault-accent)]/30"
            }`}
          >
            <KeyRound className="h-5 w-5 shrink-0 text-[var(--vault-accent)]" />
            <input
              aria-label="Redeem key"
              value={code}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => {
                setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40));
                if (state.kind === "err") setState({ kind: "idle", msg: "" });
              }}
              onKeyDown={(e) => e.key === "Enter" && valid && redeem()}
              className="min-w-0 flex-1 bg-transparent font-mono text-base tracking-widest text-white outline-none placeholder:text-[#A5B5A9]/40 sm:text-lg"
            />
            {code && (
              <button
                type="button"
                aria-label="Clear input"
                onClick={() => {
                  setCode("");
                  setState({ kind: "idle", msg: "" });
                }}
                className="rounded-lg p-1 text-[#A5B5A9] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="mt-2.5 flex items-center justify-between text-xs sm:text-sm">
            <p className={`flex items-center gap-2 ${valid ? "text-[var(--vault-accent)]" : "text-[#A5B5A9]"}`}>
              <span
                className={`h-2 w-2 rounded-full ${
                  clean.length === 16
                    ? "bg-[var(--vault-accent)]"
                    : valid
                    ? "bg-emerald-400"
                    : "bg-[#A5B5A9]/40"
                }`}
              />
              {clean.length === 16
                ? "16-character key format verified"
                : valid
                ? `${clean.length} characters (ready)`
                : clean.length > 0
                ? `${clean.length}/16 — Enter your 16-digit code`
                : "Enter your 16-digit code"}
            </p>
          </div>

          {state.kind === "err" && (
            <div role="alert" className="mt-3 flex items-center gap-2 rounded-xl bg-red-500/15 px-3.5 py-2.5 text-sm text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{state.msg}</span>
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={paste}
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-3 text-sm transition hover:bg-white/5"
            >
              <ClipboardPaste className="h-4 w-4" /> Paste
            </button>
            <button
              type="button"
              onClick={redeem}
              disabled={!valid || state.kind === "loading"}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--vault-accent)] px-6 py-3 font-semibold text-[#071B10] transition hover:brightness-110 active:scale-[.98] disabled:opacity-50"
            >
              {state.kind === "loading" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Validating Key…
                </>
              ) : (
                "Redeem"
              )}
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#A5B5A9]">
            <span>Standard keys contain 16 letters and numbers (dashes optional). Instant automated delivery.</span>
            {showExplore && (
              <div className="flex gap-3">
                <Link href="/dashboard/inventory" className="text-[var(--vault-accent)] hover:underline">
                  View My Inventory
                </Link>
                <Link href="/dashboard/marketplace" className="text-[var(--vault-accent)] hover:underline">
                  Explore Products
                </Link>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
