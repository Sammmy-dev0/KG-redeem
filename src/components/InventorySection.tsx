"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  ExternalLink,
  Monitor,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Tv,
} from "lucide-react";
import { formatCustomerTimestamp, formatResetLabel, getClientTimeZone } from "@/lib/timeDisplay";

type Item = {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  logo_url: string | null;
  created_at: string;
  delivery_status: string;
  account_status: string | null;
  expires_at: string | null;
  transferable: boolean;
  transfer_rules: string | null;
  redeemed_key?: string | null;
};

type RevealData = {
  payload: string;
  credentials: {
    email?: string;
    username?: string;
    password?: string;
    accessKey?: string;
    nfTokenUrl?: string;
    notes?: string;
    raw?: string;
  };
  nfTokenUrl?: string | null;
  canRefreshNfToken?: boolean;
  hasTvLogin?: boolean;
  instructions: string | null;
  instructionsHtml?: string | null;
  notices: string | null;
  deliveryStatus: string;
  accountStatus: string;
  assignedAt: string | null;
  expiresAt: string | null;
  transferable: boolean;
  transferRules: string | null;
  remaining: number;
  dailyLimit: number;
};

const card =
  "rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] shadow-xl shadow-black/30";

const ACCOUNT_LABELS: Record<string, string> = {
  assigned: "ACTIVE",
  disabled: "DISABLED",
  expired: "EXPIRED",
};

/** Combine structured or raw credentials cleanly into one inline deliverable string. */
function formatInlineDeliverable(reveal: RevealData): string {
  const c = reveal.credentials;
  if (c.raw && c.raw.trim()) return c.raw.trim();

  const auth =
    c.email && c.password
      ? `${c.email}:${c.password}`
      : c.username && c.password
      ? `${c.username}:${c.password}`
      : [c.email, c.username, c.password].filter(Boolean).join(":");

  const parts = [auth, c.accessKey, c.nfTokenUrl, c.notes].filter(
    (part): part is string => Boolean(part && part.trim())
  );
  return parts.length ? parts.join(" | ") : reveal.payload;
}

export default function InventorySection({ refreshSignal = 0 }: { refreshSignal?: number }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[] | null>(null);
  const [details, setDetails] = useState<Record<string, { reveal?: RevealData; err?: string }>>({});
  const [remaining, setRemaining] = useState<number>(10);
  const [dailyLimit, setDailyLimit] = useState<number>(10);
  const [resetsAt, setResetsAt] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<"all" | "active">("all");
  const [copiedId, setCopiedId] = useState<string>("");

  // Per-item action UI state
  const [confirmReplaceId, setConfirmReplaceId] = useState<string | null>(null);
  const [replaceReason, setReplaceReason] = useState<Record<string, string>>({});
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [transferOpenId, setTransferOpenId] = useState<string | null>(null);
  const [transferRecipient, setTransferRecipient] = useState<Record<string, string>>({});
  const [transferNote, setTransferNote] = useState<Record<string, string>>({});
  const [transferringId, setTransferringId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, { msg: string; err?: boolean }>>({});
  const [deviceTabs, setDeviceTabs] = useState<Record<string, "tv" | "pc" | "mobile">>({});
  const [nfLinks, setNfLinks] = useState<Record<string, { url: string; expiresIso?: string | null }>>({});
  const [nfRefreshingId, setNfRefreshingId] = useState<string | null>(null);

  const fetchDetail = useCallback(async (orderId: string) => {
    try {
      const r = await fetch(`/api/inventory/${orderId}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      setDetails((prev) => ({
        ...prev,
        [orderId]: r.ok ? { reveal: d } : { err: d.error ?? "Could not load credentials." },
      }));
    } catch {
      setDetails((prev) => ({
        ...prev,
        [orderId]: { err: "Could not load credentials." },
      }));
    }
  }, []);

  const load = useCallback(async () => {
    const tz = getClientTimeZone();
    const r = await fetch(`/api/inventory?tz=${encodeURIComponent(tz)}`, {
      cache: "no-store",
      headers: { "x-timezone": tz },
    });
    if (r.status === 401) {
      router.push("/login");
      return;
    }
    const d = await r.json().catch(() => ({}));
    const list: Item[] = d.items ?? [];
    setItems(list);
    if (typeof d.remainingChanges === "number") setRemaining(d.remainingChanges);
    if (typeof d.dailyLimit === "number") setDailyLimit(d.dailyLimit);
    if (typeof d.resetsAt === "string") setResetsAt(d.resetsAt);

    await Promise.all(list.map((it) => fetchDetail(it.id)));
  }, [router, fetchDetail]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  useEffect(() => {
    if (!resetsAt) return;
    const ms = new Date(resetsAt).getTime() - Date.now() + 1000;
    if (ms <= 0 || ms > 86_500_000) return;
    const id = setTimeout(() => load(), ms);
    return () => clearTimeout(id);
  }, [resetsAt, load]);

  async function copyVal(key: string, val: string) {
    await navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedId(key);
    setTimeout(() => {
      setCopiedId((cur) => (cur === key ? "" : cur));
    }, 1600);
  }

  async function handleReplace(orderId: string) {
    if (replacingId) return;
    setReplacingId(orderId);
    const reason = replaceReason[orderId]?.trim() || undefined;
    const timezone = getClientTimeZone();
    const r = await fetch(`/api/inventory/${orderId}/replace`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-timezone": timezone },
      body: JSON.stringify({ reason, timezone }),
    });
    const d = await r.json().catch(() => ({}));
    setReplacingId(null);
    setConfirmReplaceId(null);

    if (!r.ok) {
      setFeedback((prev) => ({
        ...prev,
        [orderId]: { msg: d.error ?? "Could not replace account.", err: true },
      }));
      return;
    }

    setReplaceReason((prev) => ({ ...prev, [orderId]: "" }));
    setFeedback((prev) => ({
      ...prev,
      [orderId]: { msg: `New account delivered (${d.remaining} change(s) left today).` },
    }));
    await load();
  }

  async function handleRefreshNfToken(orderId: string) {
    if (nfRefreshingId) return;
    setNfRefreshingId(orderId);
    const r = await fetch(`/api/inventory/${orderId}/nftoken`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    });
    const d = await r.json().catch(() => ({}));
    setNfRefreshingId(null);
    if (!r.ok || !d.loginUrl) {
      setFeedback((prev) => ({
        ...prev,
        [orderId]: { msg: d.error ?? "Could not generate fresh Netflix login link.", err: true },
      }));
      return;
    }
    setNfLinks((prev) => ({
      ...prev,
      [orderId]: { url: d.loginUrl, expiresIso: d.expiresIso ?? null },
    }));
    setFeedback((prev) => ({
      ...prev,
      [orderId]: { msg: "Fresh Netflix login link ready — click Open Netflix Login, then open netflix.com/tv2." },
    }));
  }

  async function handleTransfer(e: React.FormEvent, orderId: string) {
    e.preventDefault();
    if (transferringId) return;
    const recipient = transferRecipient[orderId]?.trim();
    if (!recipient) return;

    setTransferringId(orderId);
    const r = await fetch(`/api/inventory/${orderId}/transfer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipient,
        note: transferNote[orderId]?.trim() || undefined,
      }),
    });
    const d = await r.json().catch(() => ({}));
    setTransferringId(null);

    if (!r.ok) {
      setFeedback((prev) => ({
        ...prev,
        [orderId]: { msg: d.error ?? "Transfer failed.", err: true },
      }));
      return;
    }

    setTransferOpenId(null);
    await load();
  }

  const visibleItems = useMemo(() => {
    if (!items) return null;
    if (filterStatus === "active") {
      return items.filter((it) => (it.account_status ?? "assigned") === "assigned");
    }
    return items;
  }, [items, filterStatus]);

  return (
    <section id="inventory" className="space-y-5">
      {/* Header & Daily Changes Pill + Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--vault-accent)]">
            My Inventory
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">Your Delivered Products</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-full border border-white/10 bg-[var(--vault-card)] px-3.5 py-1.5 text-xs text-[#A5B5A9]">
            Daily account changes:{" "}
            <strong className="text-[var(--vault-accent)]">
              {remaining}/{dailyLimit}
            </strong>
          </span>
          <select
            aria-label="Filter inventory"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as "all" | "active")}
            className="rounded-xl border border-white/10 bg-[var(--vault-card)] px-3 py-1.5 text-xs text-white outline-none focus:border-[var(--vault-accent)]"
          >
            <option value="all">All Products</option>
            <option value="active">Active Only</option>
          </select>
        </div>
      </div>

      {/* Inventory Cards (Always Expanded Open View) */}
      {visibleItems === null ? (
        <div className="space-y-4">
          {[0, 1].map((i) => (
            <div key={i} className="h-52 animate-pulse rounded-3xl bg-[var(--vault-card)]/60" />
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className={`${card} p-8 text-center text-sm text-[#A5B5A9]`}>
          No products in your inventory yet. Redeem a key to unlock instant access.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleItems.map((it) => {
            const detail = details[it.id];
            const reveal = detail?.reveal;
            const inlineCreds = reveal ? formatInlineDeliverable(reveal) : "";
            const statusLabel = ACCOUNT_LABELS[it.account_status ?? "assigned"] ?? "ACTIVE";
            const isActive = (it.account_status ?? "assigned") === "assigned";
            const note = feedback[it.id];

            return (
              <article key={it.id} className={`${card} p-4 sm:p-6`}>
                {/* Top Product Header */}
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
                  <div className="flex flex-wrap items-center gap-3">
                    {it.logo_url ? (
                      <img
                        src={it.logo_url}
                        alt=""
                        className="h-10 w-10 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--vault-accent)]/30 bg-[var(--vault-accent)]/15 text-base font-bold text-[var(--vault-accent)]">
                        {it.name[0]}
                      </div>
                    )}

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-white sm:text-lg">{it.name}</h3>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            isActive
                              ? "border-[var(--vault-accent)]/35 bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]"
                              : "border-white/15 bg-white/10 text-[#A5B5A9]"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isActive ? "bg-[var(--vault-accent)]" : "bg-[#A5B5A9]"
                            }`}
                          />
                          {statusLabel}
                        </span>
                        {it.category && (
                          <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs text-[#A5B5A9]">
                            {it.category}
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                        {it.redeemed_key && (
                          <button
                            type="button"
                            onClick={() => copyVal(`${it.id}-key`, it.redeemed_key!)}
                            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[var(--vault-bg)] px-2.5 py-1 font-mono text-xs text-white transition hover:border-[var(--vault-accent)]/50"
                          >
                            <span className="text-[#A5B5A9]">KEY</span>
                            <span className="font-semibold tracking-wider">{it.redeemed_key}</span>
                            {copiedId === `${it.id}-key` ? (
                              <Check className="h-3.5 w-3.5 text-[var(--vault-accent)]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 text-[var(--vault-accent)]" />
                            )}
                          </button>
                        )}
                        <span
                          className="text-xs text-[#A5B5A9]"
                          title={formatCustomerTimestamp(it.created_at).localFull}
                        >
                          Redeemed {formatCustomerTimestamp(it.created_at).display}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Expanded Two-Column Layout */}
                <div className="grid gap-4 lg:grid-cols-12">
                  {/* Left: Single-Box Inline Deliverables + Admin-Populated Instructions */}
                  <div className="space-y-3 lg:col-span-9">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--vault-accent)]">
                          <ShieldCheck className="h-4 w-4" /> DELIVERABLES
                        </p>
                        <span className="text-xs text-[#A5B5A9]">Delivered Credentials &amp; Access</span>
                      </div>

                      {detail?.err ? (
                        <div className="rounded-2xl border border-red-400/20 bg-red-500/10 p-3.5 text-xs text-red-300">
                          {detail.err}
                        </div>
                      ) : !reveal ? (
                        <div className="h-20 animate-pulse rounded-2xl border border-white/10 bg-[var(--vault-bg)]" />
                      ) : (
                        <div className="rounded-2xl border border-white/10 bg-[var(--vault-bg)] p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs text-[#A5B5A9]">Access Credentials</span>
                            <button
                              type="button"
                              onClick={() => copyVal(`${it.id}-cred`, inlineCreds)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white transition hover:border-[var(--vault-accent)]/50 hover:bg-white/10"
                            >
                              {copiedId === `${it.id}-cred` ? (
                                <Check className="h-3.5 w-3.5 text-[var(--vault-accent)]" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              {copiedId === `${it.id}-cred` ? "Copied" : "Copy"}
                            </button>
                          </div>
                          <p className="mt-2 select-all break-words font-mono text-sm leading-relaxed text-white">
                            {inlineCreds}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Guided TV & Device Login (when Netflix product or NFToken / session cookie is attached) */}
                    {reveal?.hasTvLogin && (() => {
                      const activeTab = deviceTabs[it.id] ?? "tv";
                      const activeNfUrl = nfLinks[it.id]?.url || reveal.nfTokenUrl || null;
                      const activeNfExp = nfLinks[it.id]?.expiresIso || null;
                      const isRefreshingNf = nfRefreshingId === it.id;

                      return (
                        <div className="rounded-2xl border border-white/10 bg-[var(--vault-bg)] p-3.5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--vault-accent)]">
                              <Tv className="h-4 w-4" /> TV &amp; Device Sign-In
                            </p>
                            <div className="inline-flex rounded-xl border border-white/10 bg-[var(--vault-secondary)] p-1 text-xs">
                              {(
                                [
                                  { id: "tv", label: "TV (tv2)", icon: Tv },
                                  { id: "pc", label: "PC / Browser", icon: Monitor },
                                  { id: "mobile", label: "Mobile", icon: Smartphone },
                                ] as const
                              ).map((t) => {
                                const Icon = t.icon;
                                const sel = activeTab === t.id;
                                return (
                                  <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setDeviceTabs((prev) => ({ ...prev, [it.id]: t.id }))}
                                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${
                                      sel
                                        ? "bg-[var(--vault-accent)] text-[#071B10] font-semibold"
                                        : "text-[#A5B5A9] hover:text-white"
                                    }`}
                                  >
                                    <Icon className="h-3.5 w-3.5" />
                                    <span>{t.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {activeTab === "tv" && (
                            <div className="space-y-3 text-xs leading-relaxed text-[#A5B5A9]">
                              <ol className="list-decimal space-y-1.5 pl-4 text-white/90">
                                <li>
                                  <strong>Sign in on this browser first:</strong>{" "}
                                  {activeNfUrl
                                    ? "Click Open Netflix Login below to automatically sign into Netflix in your browser."
                                    : reveal.canRefreshNfToken
                                      ? "Click Generate Login Link below to sign into Netflix in your browser."
                                      : "Sign in at netflix.com using the credentials above."}
                                </li>
                                <li>
                                  <strong>Get your TV pairing code:</strong> Open Netflix on your Smart TV → select{" "}
                                  <span className="font-semibold text-white">Sign In</span> (or{" "}
                                  <span className="font-semibold text-white">Sign in on Web</span>) to show the TV code.
                                </li>
                                <li>
                                  <strong>Pair your TV:</strong> In the same signed-in browser, click{" "}
                                  <span className="font-semibold text-white">Open netflix.com/tv2</span> below and enter the code shown on your TV.
                                </li>
                              </ol>

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                {activeNfUrl ? (
                                  <a
                                    href={activeNfUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vault-accent)] px-3.5 py-2 text-xs font-semibold text-[#071B10] transition hover:brightness-110"
                                  >
                                    1. Open Netflix Login <ExternalLink className="h-3.5 w-3.5" />
                                  </a>
                                ) : reveal.canRefreshNfToken ? (
                                  <button
                                    type="button"
                                    disabled={isRefreshingNf}
                                    onClick={() => handleRefreshNfToken(it.id)}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vault-accent)] px-3.5 py-2 text-xs font-semibold text-[#071B10] transition hover:brightness-110 disabled:opacity-50"
                                  >
                                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingNf ? "animate-spin" : ""}`} />
                                    {isRefreshingNf ? "Generating…" : "1. Generate Netflix Login"}
                                  </button>
                                ) : (
                                  <a
                                    href="https://www.netflix.com/login"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition hover:border-[var(--vault-accent)]/60"
                                  >
                                    1. Open netflix.com/login <ExternalLink className="h-3.5 w-3.5" />
                                  </a>
                                )}

                                <a
                                  href="https://www.netflix.com/tv2"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition hover:border-[var(--vault-accent)]/60"
                                >
                                  2. Open netflix.com/tv2 <ExternalLink className="h-3.5 w-3.5" />
                                </a>

                                {reveal.canRefreshNfToken && activeNfUrl && (
                                  <button
                                    type="button"
                                    disabled={isRefreshingNf}
                                    onClick={() => handleRefreshNfToken(it.id)}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-xs font-medium text-[#A5B5A9] hover:text-white disabled:opacity-50"
                                  >
                                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingNf ? "animate-spin" : ""}`} />
                                    {isRefreshingNf ? "Refreshing…" : "Refresh Link"}
                                  </button>
                                )}

                                {activeNfUrl && (
                                  <button
                                    type="button"
                                    onClick={() => copyVal(`${it.id}-nf`, activeNfUrl)}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-xs font-medium text-white hover:bg-white/5"
                                  >
                                    {copiedId === `${it.id}-nf` ? (
                                      <Check className="h-3.5 w-3.5 text-[var(--vault-accent)]" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                    {copiedId === `${it.id}-nf` ? "Copied Link" : "Copy Login Link"}
                                  </button>
                                )}
                              </div>
                              {activeNfExp && (
                                <p className="text-[11px] text-[#A5B5A9]">
                                  Fresh login link valid until {new Date(activeNfExp).toLocaleString()}
                                </p>
                              )}
                            </div>
                          )}

                          {activeTab === "pc" && (
                            <div className="space-y-2.5 text-xs leading-relaxed text-[#A5B5A9]">
                              <p className="text-white/90">
                                Use the direct NFToken browser link to sign straight into your desktop browser, or sign in with the credentials above.
                              </p>
                              <div className="flex flex-wrap items-center gap-2">
                                {activeNfUrl ? (
                                  <>
                                    <a
                                      href={activeNfUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vault-accent)] px-3.5 py-2 text-xs font-semibold text-[#071B10] transition hover:brightness-110"
                                    >
                                      Open Netflix <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => copyVal(`${it.id}-nf-pc`, activeNfUrl)}
                                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-xs font-medium text-white hover:bg-white/5"
                                    >
                                      {copiedId === `${it.id}-nf-pc` ? (
                                        <Check className="h-3.5 w-3.5 text-[var(--vault-accent)]" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                      {copiedId === `${it.id}-nf-pc` ? "Copied" : "Copy Login URL"}
                                    </button>
                                  </>
                                ) : reveal.canRefreshNfToken ? (
                                  <button
                                    type="button"
                                    disabled={isRefreshingNf}
                                    onClick={() => handleRefreshNfToken(it.id)}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vault-accent)] px-3.5 py-2 text-xs font-semibold text-[#071B10]"
                                  >
                                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingNf ? "animate-spin" : ""}`} />
                                    {isRefreshingNf ? "Generating…" : "Generate Browser Login Link"}
                                  </button>
                                ) : (
                                  <a
                                    href="https://www.netflix.com/login"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vault-accent)] px-3.5 py-2 text-xs font-semibold text-[#071B10]"
                                  >
                                    Open netflix.com <ExternalLink className="h-3.5 w-3.5" />
                                  </a>
                                )}
                              </div>
                            </div>
                          )}

                          {activeTab === "mobile" && (
                            <div className="space-y-2.5 text-xs leading-relaxed text-[#A5B5A9]">
                              <ol className="list-decimal space-y-1 pl-4 text-white/90">
                                <li>
                                  <strong>Android / iPhone:</strong> Copy or tap the login URL below in Safari or Chrome (avoid in-app browsers if redirected).
                                </li>
                                <li>
                                  To pair a TV from your phone, sign in with the link first, then open{" "}
                                  <a
                                    href="https://www.netflix.com/tv2"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[var(--vault-link,var(--vault-accent))] underline"
                                  >
                                    netflix.com/tv2
                                  </a>{" "}
                                  in the same mobile browser.
                                </li>
                              </ol>
                              <div className="flex flex-wrap items-center gap-2">
                                {activeNfUrl ? (
                                  <>
                                    <a
                                      href={activeNfUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vault-accent)] px-3.5 py-2 text-xs font-semibold text-[#071B10]"
                                    >
                                      Open Netflix <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => copyVal(`${it.id}-nf-mob`, activeNfUrl)}
                                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-xs font-medium text-white hover:bg-white/5"
                                    >
                                      {copiedId === `${it.id}-nf-mob` ? (
                                        <Check className="h-3.5 w-3.5 text-[var(--vault-accent)]" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                      {copiedId === `${it.id}-nf-mob` ? "Copied" : "Copy Link"}
                                    </button>
                                  </>
                                ) : reveal.canRefreshNfToken ? (
                                  <button
                                    type="button"
                                    disabled={isRefreshingNf}
                                    onClick={() => handleRefreshNfToken(it.id)}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vault-accent)] px-3.5 py-2 text-xs font-semibold text-[#071B10]"
                                  >
                                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingNf ? "animate-spin" : ""}`} />
                                    {isRefreshingNf ? "Generating…" : "Generate Mobile Login Link"}
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Instructions Section (Blank unless Admin sets Delivery Instructions in Product Settings) */}
                    <div className="rounded-2xl border border-white/10 bg-[var(--vault-bg)]/70 p-3.5">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#A5B5A9]">
                        Instructions
                      </p>
                      <div className="mt-2 min-h-[44px] text-sm leading-relaxed text-white/90">
                        {reveal?.instructionsHtml ? (
                          <div
                            className="kg-rich-links space-y-1.5 [&_a]:text-[var(--vault-link,var(--vault-accent))] [&_a]:underline [&_code]:rounded [&_code]:bg-white/10 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-sm [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-medium [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
                            dangerouslySetInnerHTML={{ __html: reveal.instructionsHtml }}
                          />
                        ) : reveal?.instructions ? (
                          <p>{reveal.instructions}</p>
                        ) : null}
                      </div>
                    </div>

                    {note && (
                      <p
                        role="status"
                        className={`rounded-xl px-3.5 py-2 text-xs ${
                          note.err
                            ? "bg-red-500/15 text-red-300"
                            : "bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]"
                        }`}
                      >
                        {note.msg}
                      </p>
                    )}
                  </div>

                  {/* Right Sidebar Action Column */}
                  <div className="flex flex-col gap-2.5 lg:col-span-3 lg:pt-6">
                    {confirmReplaceId !== it.id ? (
                      <button
                        type="button"
                        disabled={!reveal || remaining <= 0 || replacingId === it.id}
                        onClick={() => setConfirmReplaceId(it.id)}
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[var(--vault-secondary)] px-3.5 py-2.5 text-xs font-medium text-white transition hover:border-[var(--vault-accent)]/60 hover:bg-white/5 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${replacingId === it.id ? "animate-spin" : ""}`} />
                        Get different account
                      </button>
                    ) : (
                      <div className="space-y-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs">
                        <p className="font-medium text-amber-200">Replace this account from stock?</p>
                        <input
                          value={replaceReason[it.id] ?? ""}
                          onChange={(e) =>
                            setReplaceReason((prev) => ({ ...prev, [it.id]: e.target.value }))
                          }
                          placeholder="Optional reason"
                          className="w-full rounded-lg border border-white/15 bg-[var(--vault-bg)] px-2.5 py-1.5 text-xs text-white placeholder:text-[#A5B5A9]/60 outline-none focus:border-amber-400"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={replacingId === it.id}
                            onClick={() => handleReplace(it.id)}
                            className="flex-1 rounded-lg bg-amber-400 px-2.5 py-1.5 font-semibold text-[#071B10] disabled:opacity-50"
                          >
                            {replacingId === it.id ? "Replacing…" : "Confirm"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmReplaceId(null)}
                            className="rounded-lg border border-white/15 px-2.5 py-1.5 text-white hover:bg-white/10"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {it.transferable && (
                      <button
                        type="button"
                        onClick={() => setTransferOpenId((cur) => (cur === it.id ? null : it.id))}
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[var(--vault-secondary)] px-3.5 py-2.5 text-xs font-medium text-white transition hover:border-[var(--vault-accent)]/60 hover:bg-white/5"
                      >
                        <Send className="h-3.5 w-3.5" /> Transfer
                      </button>
                    )}

                    <p className="px-1 text-center text-xs text-[#A5B5A9]">
                      Up to {dailyLimit} changes/day (
                      <strong className="text-[var(--vault-accent)]">{remaining}</strong> left) ·{" "}
                      {formatResetLabel(resetsAt)}
                    </p>

                    {it.transferable && transferOpenId === it.id && (
                      <form
                        onSubmit={(e) => handleTransfer(e, it.id)}
                        className="space-y-2 rounded-xl border border-[var(--vault-accent)]/30 bg-[var(--vault-bg)] p-3"
                      >
                        {it.transfer_rules && (
                          <p className="text-xs text-[#A5B5A9]">{it.transfer_rules}</p>
                        )}
                        <input
                          required
                          value={transferRecipient[it.id] ?? ""}
                          onChange={(e) =>
                            setTransferRecipient((prev) => ({ ...prev, [it.id]: e.target.value }))
                          }
                          placeholder="Recipient username or email"
                          className="w-full rounded-lg border border-white/15 bg-[var(--vault-secondary)] px-2.5 py-1.5 text-xs text-white placeholder:text-[#A5B5A9]/60 outline-none focus:border-[var(--vault-accent)]"
                        />
                        <input
                          value={transferNote[it.id] ?? ""}
                          onChange={(e) =>
                            setTransferNote((prev) => ({ ...prev, [it.id]: e.target.value }))
                          }
                          placeholder="Optional note"
                          className="w-full rounded-lg border border-white/15 bg-[var(--vault-secondary)] px-2.5 py-1.5 text-xs text-white placeholder:text-[#A5B5A9]/60 outline-none focus:border-[var(--vault-accent)]"
                        />
                        <button
                          disabled={transferringId === it.id}
                          className="w-full rounded-lg bg-[var(--vault-accent)] px-3 py-1.5 text-xs font-semibold text-[#071B10] transition hover:brightness-110 disabled:opacity-50"
                        >
                          {transferringId === it.id ? "Transferring…" : "Confirm Transfer"}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
