"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Info,
  Monitor,
  Play,
  RefreshCw,
  Send,
  Shield,
  ShieldCheck,
  Smartphone,
  Tv,
  Zap,
} from "lucide-react";
import { formatDeviceNfTokenUrl } from "@/lib/nftoken";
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
  walkthroughAndroidUrl?: string | null;
  walkthroughIosUrl?: string | null;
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

/** Check if standard email/password/accessKey credentials exist alongside NFToken URL. */
function hasTraditionalCreds(reveal: RevealData): boolean {
  const c = reveal.credentials;
  return Boolean(c.email || c.username || c.password || (c.accessKey && !/nftoken=/i.test(c.accessKey)));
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
  const [deviceTabs, setDeviceTabs] = useState<Record<string, "pc" | "mobile" | "tv">>({});
  const [videoOsTabs, setVideoOsTabs] = useState<Record<string, "android" | "ios">>({});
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
    setNfLinks((prev) => {
      const next = { ...prev };
      delete next[orderId];
      return next;
    });
    setFeedback((prev) => ({
      ...prev,
      [orderId]: {
        msg: d.verified
          ? `✓ Verified active cookie & fresh NFToken delivered (${d.remaining} change(s) left today).`
          : `New account delivered (${d.remaining} change(s) left today).`,
      },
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
        [orderId]: { msg: d.error ?? "Could not generate a fresh login link.", err: true },
      }));
      return;
    }
    setNfLinks((prev) => ({
      ...prev,
      [orderId]: { url: d.loginUrl, expiresIso: d.expiresIso ?? null },
    }));
    setFeedback((prev) => ({
      ...prev,
      [orderId]: { msg: "Fresh activation link ready! Click Copy or Open below." },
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
    <section id="inventory" className="min-w-0 max-w-full space-y-5 overflow-x-hidden">
      {/* Header & Daily Changes Pill + Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--vault-accent)]">
            My Inventory
          </p>
          <h2 className="mt-0.5 text-2xl font-bold tracking-tight text-white">Your Delivered Products</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="rounded-xl border border-white/10 bg-[var(--vault-secondary)] px-3.5 py-2 text-xs">
            <span className="text-[#A5B5A9]">Daily account changes: </span>
            <strong className="text-[var(--vault-accent)]">
              {remaining}/{dailyLimit}
            </strong>
          </div>

          <select
            aria-label="Filter inventory status"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as "all" | "active")}
            className="rounded-xl border border-white/15 bg-[var(--vault-secondary)] px-3 py-2 text-xs font-medium text-white outline-none focus:border-[var(--vault-accent)]"
          >
            <option value="all">All Products</option>
            <option value="active">Active Only</option>
          </select>
        </div>
      </div>

      {/* Inventory Cards */}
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
            const isTvMode = Boolean(reveal?.hasTvLogin);
            const activeTab = deviceTabs[it.id] ?? "pc";
            const rawNfUrl = nfLinks[it.id]?.url || reveal?.nfTokenUrl || null;
            const activeNfUrl = rawNfUrl
              ? formatDeviceNfTokenUrl(rawNfUrl, activeTab === "mobile" ? "mobile" : "pc")
              : null;
            const isRefreshingNf = nfRefreshingId === it.id;
            const showInstructions = Boolean(reveal?.instructionsHtml || reveal?.instructions);

            return (
              <article
                key={it.id}
                className={`${card} min-w-0 max-w-full overflow-hidden p-4 sm:p-6 ${
                  isTvMode ? "border-l-2 border-l-red-500/80" : ""
                }`}
              >
                {/* Top Product Header */}
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
                  <div className="flex min-w-0 flex-wrap items-center gap-3">
                    {it.logo_url ? (
                      <img
                        src={it.logo_url}
                        alt=""
                        className="h-10 w-10 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-base font-bold ${
                          isTvMode
                            ? "border-red-500/35 bg-red-500/15 text-red-400"
                            : "border-[var(--vault-accent)]/30 bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]"
                        }`}
                      >
                        {it.name[0]}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-white sm:text-lg">{it.name}</h3>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            isActive
                              ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-400"
                              : "border-white/15 bg-white/10 text-[#A5B5A9]"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isActive ? "bg-emerald-400" : "bg-[#A5B5A9]"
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
                            className="inline-flex max-w-full items-center gap-2 rounded-lg border border-white/15 bg-[var(--vault-bg)] px-2.5 py-1 font-mono text-xs text-white transition hover:border-[var(--vault-accent)]/50"
                          >
                            <span className="shrink-0 text-[#A5B5A9]">KEY</span>
                            <span className="truncate font-semibold tracking-wider">{it.redeemed_key}</span>
                            {copiedId === `${it.id}-key` ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-[var(--vault-accent)]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 shrink-0 text-[var(--vault-accent)]" />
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

                {/* Responsive Two-Column Layout (min-w-0 prevents long tokens from blowing up mobile width) */}
                <div className="grid min-w-0 gap-4 lg:grid-cols-12">
                  {/* Left: Device Panel or Credentials + Instructions */}
                  <div className="min-w-0 space-y-3 lg:col-span-9">
                    {detail?.err ? (
                      <div className="rounded-2xl border border-red-400/20 bg-red-500/10 p-3.5 text-xs text-red-300">
                        {detail.err}
                      </div>
                    ) : !reveal ? (
                      <div className="h-24 animate-pulse rounded-2xl border border-white/10 bg-[var(--vault-bg)]" />
                    ) : isTvMode ? (
                      /* === SLEEK NETFLIX / DEVICE LOGIN VIEW === */
                      <div className="min-w-0 space-y-3">
                        {/* If traditional credentials also exist on this item, show them compactly */}
                        {hasTraditionalCreds(reveal) && (
                          <div className="min-w-0 rounded-2xl border border-white/10 bg-[var(--vault-bg)] p-3.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs text-[#A5B5A9]">Account Credentials</span>
                              <button
                                type="button"
                                onClick={() => copyVal(`${it.id}-cred`, inlineCreds)}
                                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/10"
                              >
                                {copiedId === `${it.id}-cred` ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                {copiedId === `${it.id}-cred` ? "Copied" : "Copy"}
                              </button>
                            </div>
                            <p className="mt-1.5 min-w-0 break-all font-mono text-xs leading-relaxed text-white sm:text-sm">
                              {inlineCreds}
                            </p>
                          </div>
                        )}

                        <div className="min-w-0 space-y-3.5 rounded-2xl border border-white/10 bg-[var(--vault-bg)]/85 p-3.5 sm:p-4">
                          {/* SELECT YOUR DEVICE */}
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-red-500/35 bg-red-500/15 text-red-400">
                              <Zap className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-white">
                                Select Your Device
                              </p>
                              <p className="text-xs text-[#A5B5A9]">The link works on PC, phone, or TV.</p>
                            </div>
                          </div>

                          {/* 3 Sleek Selector Tiles */}
                          <div className="grid grid-cols-3 gap-2 sm:gap-3">
                            {(
                              [
                                { id: "pc", label: "PC / Browser", icon: Monitor },
                                { id: "mobile", label: "Mobile", icon: Smartphone },
                                { id: "tv", label: "TV", icon: Tv },
                              ] as const
                            ).map((t) => {
                              const Icon = t.icon;
                              const active = activeTab === t.id;
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => setDeviceTabs((prev) => ({ ...prev, [it.id]: t.id }))}
                                  className={`relative flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-center transition sm:py-3 ${
                                    active
                                      ? "border-white/60 bg-white/[0.07] text-white shadow-sm"
                                      : "border-white/10 bg-white/[0.02] text-[#A5B5A9] hover:border-white/25 hover:text-white"
                                  }`}
                                >
                                  <Icon className={`h-4 w-4 ${active ? "text-red-400" : ""}`} />
                                  <span className="text-[10.5px] font-semibold uppercase tracking-wide sm:text-xs">
                                    {t.label}
                                  </span>
                                  {active && (
                                    <span className="absolute bottom-0 left-1/2 h-0.5 w-8 -translate-x-1/2 rounded-full bg-red-500" />
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          {/* PC / BROWSER TAB */}
                          {activeTab === "pc" && (
                            <div className="min-w-0 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <span className="font-semibold uppercase tracking-wider text-[#A5B5A9]">
                                  Activation URL
                                </span>
                                {nfLinks[it.id]?.expiresIso && (
                                  <span className="text-[#A5B5A9]">
                                    Valid until {new Date(nfLinks[it.id].expiresIso!).toLocaleTimeString()}
                                  </span>
                                )}
                              </div>

                              {activeNfUrl ? (
                                <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-white/15 bg-black/40 p-2 sm:flex-nowrap">
                                  <span className="min-w-0 flex-1 truncate px-1.5 font-mono text-xs text-white/90">
                                    {activeNfUrl}
                                  </span>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => copyVal(`${it.id}-nf-pc`, activeNfUrl)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500"
                                    >
                                      {copiedId === `${it.id}-nf-pc` ? (
                                        <Check className="h-3.5 w-3.5" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                      {copiedId === `${it.id}-nf-pc` ? "Copied" : "Copy"}
                                    </button>
                                    <a
                                      href={activeNfUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white transition hover:border-white/35"
                                    >
                                      <ExternalLink className="h-3.5 w-3.5" /> Open
                                    </a>
                                  </div>
                                </div>
                              ) : reveal.canRefreshNfToken ? (
                                <button
                                  type="button"
                                  disabled={isRefreshingNf}
                                  onClick={() => handleRefreshNfToken(it.id)}
                                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--vault-accent)] px-4 py-2.5 text-xs font-semibold text-[#071B10] transition hover:brightness-110 disabled:opacity-50"
                                >
                                  <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingNf ? "animate-spin" : ""}`} />
                                  {isRefreshingNf ? "Generating Activation URL…" : "Generate Activation URL"}
                                </button>
                              ) : (
                                <a
                                  href="https://www.netflix.com/login"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white hover:border-white/30"
                                >
                                  Open netflix.com/login <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              )}

                              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs leading-relaxed">
                                <p className="flex items-center gap-1.5 font-semibold text-red-400">
                                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                  If Netflix asks for an email or password
                                </p>
                                <p className="mt-1 text-[#A5B5A9]">
                                  The link has expired. <strong className="text-white">Do not enter any credentials.</strong>{" "}
                                  Click <strong className="text-white">Get a new login</strong> on the right (or{" "}
                                  <strong className="text-white">Get different account</strong>) for a fresh link.
                                </p>
                              </div>

                              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs leading-relaxed">
                                <p className="flex items-center gap-1.5 font-semibold text-sky-400">
                                  <Info className="h-3.5 w-3.5 shrink-0" />
                                  Link not logging you in?
                                </p>
                                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[#A5B5A9]">
                                  <li>
                                    Open the link in an <strong className="text-white">incognito/private window</strong> — existing Netflix cookies block the login.
                                  </li>
                                  <li>Make sure you&apos;re fully signed out of any current Netflix account first.</li>
                                  <li>Disable VPN/proxy and ad-blockers, then click Get a new login.</li>
                                  <li>Try a different browser (Chrome / Edge / Firefox).</li>
                                  <li>Still stuck? Use Get different account or contact support.</li>
                                </ol>
                              </div>
                            </div>
                          )}

                          {/* MOBILE TAB */}
                          {activeTab === "mobile" && (
                            <div className="min-w-0 space-y-3">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold uppercase tracking-wider text-[#A5B5A9]">
                                  Mobile Activation URL
                                </span>
                              </div>

                              {activeNfUrl ? (
                                <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-white/15 bg-black/40 p-2 sm:flex-nowrap">
                                  <span className="min-w-0 flex-1 truncate px-1.5 font-mono text-xs text-white/90">
                                    {activeNfUrl}
                                  </span>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => copyVal(`${it.id}-nf-mob`, activeNfUrl)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500"
                                    >
                                      {copiedId === `${it.id}-nf-mob` ? (
                                        <Check className="h-3.5 w-3.5" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                      {copiedId === `${it.id}-nf-mob` ? "Copied" : "Copy"}
                                    </button>
                                    <a
                                      href={activeNfUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white transition hover:border-white/35"
                                    >
                                      <ExternalLink className="h-3.5 w-3.5" /> Open
                                    </a>
                                  </div>
                                </div>
                              ) : reveal.canRefreshNfToken ? (
                                <button
                                  type="button"
                                  disabled={isRefreshingNf}
                                  onClick={() => handleRefreshNfToken(it.id)}
                                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--vault-accent)] px-4 py-2.5 text-xs font-semibold text-[#071B10] transition hover:brightness-110 disabled:opacity-50"
                                >
                                  <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingNf ? "animate-spin" : ""}`} />
                                  {isRefreshingNf ? "Generating Mobile URL…" : "Generate Mobile Activation URL"}
                                </button>
                              ) : null}

                              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs leading-relaxed">
                                <p className="flex items-center gap-1.5 font-semibold text-red-400">
                                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                  If Netflix asks for an email or password
                                </p>
                                <p className="mt-1 text-[#A5B5A9]">
                                  The link has expired. <strong className="text-white">Do not enter any credentials.</strong>{" "}
                                  Click <strong className="text-white">Get a new login</strong> on the right for a fresh link.
                                </p>
                              </div>

                              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs leading-relaxed">
                                <p className="font-semibold text-amber-300">Mobile watch tip</p>
                                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[#A5B5A9]">
                                  <li>Log out of your current Netflix account and delete/clear data of the Netflix app.</li>
                                  <li>Copy the activation link above and open it in your phone&apos;s browser (Chrome/Safari).</li>
                                  <li>
                                    When <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-[11px] text-white">netflix.com/unsupported</code> appears, tap <strong className="text-white">Open App</strong>.
                                  </li>
                                  <li>Install Netflix from the Play Store / App Store if you don&apos;t have it yet.</li>
                                  <li>Open Netflix, then return to the browser and tap <strong className="text-white">Open App</strong> again.</li>
                                  <li>Wait about 30 seconds — Netflix should sign in cleanly on your mobile app.</li>
                                </ol>
                              </div>

                              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs leading-relaxed">
                                <p className="flex items-center gap-1.5 font-semibold text-red-400">
                                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                  iPhone users — important
                                </p>
                                <p className="mt-1 text-[#A5B5A9]">
                                  Open <strong className="text-white">Settings → Apps → Safari</strong> and turn{" "}
                                  <strong className="text-white">OFF &quot;Block Pop-ups&quot;</strong>. If it stays on, Safari will silently block the activation redirect and won&apos;t open the Netflix app.
                                </p>
                              </div>

                              {/* Video Walkthrough (shown when Admin sets Android or iOS walkthrough video URL) */}
                              {(reveal.walkthroughAndroidUrl || reveal.walkthroughIosUrl) && (() => {
                                const os =
                                  videoOsTabs[it.id] ??
                                  (reveal.walkthroughAndroidUrl ? "android" : "ios");
                                const videoUrl =
                                  os === "android"
                                    ? reveal.walkthroughAndroidUrl
                                    : reveal.walkthroughIosUrl;
                                return (
                                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-400">
                                        <Play className="h-3.5 w-3.5" /> Video walkthrough
                                      </span>
                                      <div className="inline-flex rounded-lg border border-white/15 bg-black/40 p-0.5 text-[10.5px] font-semibold">
                                        {reveal.walkthroughAndroidUrl && (
                                          <button
                                            type="button"
                                            onClick={() => setVideoOsTabs((p) => ({ ...p, [it.id]: "android" }))}
                                            className={`rounded-md px-2.5 py-1 transition ${
                                              os === "android" ? "bg-red-600 text-white" : "text-[#A5B5A9]"
                                            }`}
                                          >
                                            ANDROID
                                          </button>
                                        )}
                                        {reveal.walkthroughIosUrl && (
                                          <button
                                            type="button"
                                            onClick={() => setVideoOsTabs((p) => ({ ...p, [it.id]: "ios" }))}
                                            className={`rounded-md px-2.5 py-1 transition ${
                                              os === "ios" ? "bg-red-600 text-white" : "text-[#A5B5A9]"
                                            }`}
                                          >
                                            IOS
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                    {videoUrl && (
                                      <video
                                        key={videoUrl}
                                        controls
                                        playsInline
                                        preload="metadata"
                                        src={videoUrl}
                                        className="max-h-72 w-full rounded-xl border border-white/10 bg-black object-contain"
                                      />
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          )}

                          {/* TV TAB */}
                          {activeTab === "tv" && (
                            <div className="min-w-0 space-y-3">
                              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-3">
                                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-red-400">
                                  <Tv className="h-4 w-4 shrink-0" /> Sign In on TV
                                </p>

                                <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-[#A5B5A9]">
                                  <li>
                                    Open Netflix on your TV → choose <strong className="text-white">Sign In</strong> (or{" "}
                                    <strong className="text-white">Sign in on Web</strong>) to display the TV code on screen.
                                  </li>
                                  <li>
                                    Click <strong className="text-white">1. Open Netflix Login</strong> below to sign into Netflix in this browser.
                                  </li>
                                  <li>
                                    In the same signed-in browser, click{" "}
                                    <strong className="text-white">2. Login TV</strong> and enter the code shown on your TV.
                                  </li>
                                </ol>

                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                  {activeNfUrl ? (
                                    <a
                                      href={activeNfUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-500"
                                    >
                                      1. Open Netflix Login <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                  ) : reveal.canRefreshNfToken ? (
                                    <button
                                      type="button"
                                      disabled={isRefreshingNf}
                                      onClick={() => handleRefreshNfToken(it.id)}
                                      className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-50"
                                    >
                                      <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingNf ? "animate-spin" : ""}`} />
                                      {isRefreshingNf ? "Generating…" : "1. Generate Netflix Login"}
                                    </button>
                                  ) : (
                                    <a
                                      href="https://www.netflix.com/login"
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15"
                                    >
                                      1. Open netflix.com/login <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                  )}

                                  <a
                                    href="https://www.netflix.com/tv2"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition hover:border-white/35"
                                  >
                                    2. Login TV <ExternalLink className="h-3.5 w-3.5" />
                                  </a>

                                  {activeNfUrl && (
                                    <button
                                      type="button"
                                      onClick={() => copyVal(`${it.id}-nf-tv`, activeNfUrl)}
                                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-xs font-medium text-white hover:bg-white/5"
                                    >
                                      {copiedId === `${it.id}-nf-tv` ? (
                                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                      {copiedId === `${it.id}-nf-tv` ? "Copied Link" : "Copy Link"}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Bottom Expiry Shield Bar */}
                          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11.5px] text-[#A5B5A9]">
                            <Shield className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                            <span>
                              Links expire shortly after delivery. If it stops working, click{" "}
                              <strong className="text-white">Get a new login</strong> for a fresh link.
                            </span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* === STANDARD DELIVERABLES BOX (Paramount+, Spotify, License Keys, etc.) === */
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--vault-accent)]">
                            <ShieldCheck className="h-4 w-4" /> DELIVERABLES
                          </p>
                          <span className="text-xs text-[#A5B5A9]">Delivered Credentials &amp; Access</span>
                        </div>

                        <div className="min-w-0 rounded-2xl border border-white/10 bg-[var(--vault-bg)] p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs text-[#A5B5A9]">Access Credentials</span>
                            <button
                              type="button"
                              onClick={() => copyVal(`${it.id}-cred`, inlineCreds)}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white transition hover:border-[var(--vault-accent)]/50 hover:bg-white/10"
                            >
                              {copiedId === `${it.id}-cred` ? (
                                <Check className="h-3.5 w-3.5 text-[var(--vault-accent)]" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              {copiedId === `${it.id}-cred` ? "Copied" : "Copy"}
                            </button>
                          </div>
                          <p className="mt-2 min-w-0 select-all break-all font-mono text-sm leading-relaxed text-white">
                            {inlineCreds}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Instructions Section (Only rendered when Admin configured instructions) */}
                    {showInstructions && (
                      <div className="min-w-0 rounded-2xl border border-white/10 bg-[var(--vault-bg)]/70 p-3.5">
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#A5B5A9]">
                          Instructions
                        </p>
                        <div className="mt-2 min-w-0 break-words text-sm leading-relaxed text-white/90">
                          {reveal?.instructionsHtml ? (
                            <div
                              className="kg-rich-links min-w-0 space-y-1.5 break-words [&_a]:text-[var(--vault-link,var(--vault-accent))] [&_a]:underline [&_code]:rounded [&_code]:bg-white/10 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-sm [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-medium [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
                              dangerouslySetInnerHTML={{ __html: reveal.instructionsHtml }}
                            />
                          ) : reveal?.instructions ? (
                            <p>{reveal.instructions}</p>
                          ) : null}
                        </div>
                      </div>
                    )}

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
                  <div className="min-w-0 flex flex-col gap-2.5 lg:col-span-3 lg:pt-2">
                    {reveal?.canRefreshNfToken && (
                      <button
                        type="button"
                        disabled={isRefreshingNf}
                        onClick={() => handleRefreshNfToken(it.id)}
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-[var(--vault-secondary)] px-3.5 py-2.5 text-xs font-semibold text-white transition hover:border-[var(--vault-accent)]/60 hover:bg-white/10 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingNf ? "animate-spin" : ""}`} />
                        {isRefreshingNf ? "Refreshing login…" : "Get a new login"}
                      </button>
                    )}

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
                        <p className="font-medium text-amber-200">
                          {isTvMode
                            ? "Switch & auto-check stock for a valid NFToken?"
                            : "Replace this account from stock?"}
                        </p>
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
                            {replacingId === it.id ? (isTvMode ? "Checking…" : "Replacing…") : "Confirm"}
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
