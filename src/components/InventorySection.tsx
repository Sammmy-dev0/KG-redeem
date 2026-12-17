"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Copy,
  Check,
  RefreshCw,
  Send,
  X,
  ShieldCheck,
  AlertTriangle,
  Info,
} from "lucide-react";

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
};

type RevealData = {
  payload: string;
  credentials: {
    email?: string;
    username?: string;
    password?: string;
    accessKey?: string;
    notes?: string;
    raw?: string;
  };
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
  assigned: "Active",
  disabled: "Disabled",
  expired: "Expired",
};

export default function InventorySection({ refreshSignal = 0 }: { refreshSignal?: number }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[] | null>(null);
  const [remaining, setRemaining] = useState<number>(7);
  const [dailyLimit, setDailyLimit] = useState<number>(7);
  const [openItemData, setOpenItemData] = useState<{
    item: Item;
    reveal?: RevealData;
    err?: string;
    note?: string;
    noteErr?: boolean;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string>("");
  const [replaceReason, setReplaceReason] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferRecipient, setTransferRecipient] = useState("");
  const [transferNote, setTransferNote] = useState("");
  const [transferring, setTransferring] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/inventory", { cache: "no-store" });
    if (r.status === 401) {
      router.push("/login");
      return;
    }
    const d = await r.json().catch(() => ({}));
    setItems(d.items ?? []);
    if (typeof d.remainingChanges === "number") setRemaining(d.remainingChanges);
    if (typeof d.dailyLimit === "number") setDailyLimit(d.dailyLimit);
  }, [router]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  async function openModal(item: Item) {
    setOpenItemData({ item });
    setCopiedKey("");
    setShowTransfer(false);
    setReplaceReason("");
    setTransferRecipient("");
    setTransferNote("");

    const r = await fetch(`/api/inventory/${item.id}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    setOpenItemData({
      item,
      ...(r.ok ? { reveal: d } : { err: d.error ?? "Could not load credentials." }),
    });
  }

  async function copyVal(key: string, val: string) {
    await navigator.clipboard.writeText(val).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1800);
  }

  async function handleReplace() {
    if (!openItemData || replacing) return;
    if (!confirm("Request a different account from available stock? Your current account will be retired.")) return;

    setReplacing(true);
    const r = await fetch(`/api/inventory/${openItemData.item.id}/replace`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: replaceReason.trim() || undefined }),
    });
    const d = await r.json().catch(() => ({}));
    setReplacing(false);

    if (!r.ok) {
      setOpenItemData({ ...openItemData, note: d.error ?? "Could not replace account.", noteErr: true });
      return;
    }

    await openModal(openItemData.item);
    setOpenItemData((prev) =>
      prev ? { ...prev, note: `Replacement delivered! ${d.remaining} daily change(s) remaining.` } : null
    );
    load();
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!openItemData || transferring) return;
    if (!confirm(`Transfer ${openItemData.item.name} to "${transferRecipient}"? You will lose access to this item.`)) {
      return;
    }

    setTransferring(true);
    const r = await fetch(`/api/inventory/${openItemData.item.id}/transfer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipient: transferRecipient, note: transferNote || undefined }),
    });
    const d = await r.json().catch(() => ({}));
    setTransferring(false);

    if (!r.ok) {
      setOpenItemData({ ...openItemData, note: d.error ?? "Transfer failed.", noteErr: true });
      return;
    }

    setOpenItemData(null);
    load();
  }

  const credRow = (label: string, key: string, value?: string) => {
    if (!value) return null;
    return (
      <div className="rounded-xl border border-white/10 bg-[var(--vault-bg)] p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-[#A5B5A9]">{label}</span>
          <button
            type="button"
            onClick={() => copyVal(key, value)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-xs hover:bg-white/5"
          >
            {copiedKey === key ? <Check className="h-3.5 w-3.5 text-[var(--vault-accent)]" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedKey === key ? "Copied" : "Copy"}
          </button>
        </div>
        <p className="mt-1 select-all break-all font-mono text-sm text-white">{value}</p>
      </div>
    );
  };

  return (
    <section id="inventory" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-semibold">My Inventory</h2>
        <span className="rounded-full border border-white/10 bg-[var(--vault-card)] px-3.5 py-1 text-xs text-[#A5B5A9]">
          Daily account changes available: <strong className="text-[var(--vault-accent)]">{remaining}/{dailyLimit}</strong>
        </span>
      </div>

      {items === null ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-3xl bg-[var(--vault-card)]/60" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className={`${card} p-8 text-center text-[#A5B5A9]`}>
          No products in your inventory yet. Redeem a key to unlock instant access.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {items.map((it) => (
            <button
              key={it.id}
              onClick={() => openModal(it)}
              className={`${card} p-5 text-left transition hover:-translate-y-0.5 hover:border-[var(--vault-accent)]/50`}
            >
              <div className="flex items-center gap-4">
                {it.logo_url ? (
                  <img src={it.logo_url} alt="" className="h-12 w-12 rounded-xl object-cover" />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--vault-accent)]/15 text-xl font-bold text-[var(--vault-accent)]">
                    {it.name[0]}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-white">{it.name}</p>
                  <p className="truncate text-sm text-[#A5B5A9]">{it.description}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-[var(--vault-accent)]/15 px-2.5 py-1 capitalize text-[var(--vault-accent)]">
                  {it.delivery_status}
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-1">
                  {ACCOUNT_LABELS[it.account_status ?? ""] ?? "Active"}
                </span>
                <span className="rounded-full bg-white/5 px-2.5 py-1 text-[#A5B5A9]">
                  {remaining} changes left
                </span>
                <span className="ml-auto text-[#A5B5A9]">
                  Redeemed {new Date(it.created_at).toLocaleDateString()}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {openItemData && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
          onClick={() => setOpenItemData(null)}
        >
          <div
            className={`${card} animate-pop max-h-[90vh] w-full max-w-xl overflow-y-auto p-6`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-semibold text-white">{openItemData.item.name}</h3>
                <p className="text-xs text-[#A5B5A9]">
                  Encrypted delivery · Status: {ACCOUNT_LABELS[openItemData.item.account_status ?? ""] ?? "Active"}
                </p>
              </div>
              <button
                aria-label="Close"
                onClick={() => setOpenItemData(null)}
                className="rounded-lg p-1.5 text-[#A5B5A9] hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {openItemData.err ? (
              <p className="mt-4 rounded-xl bg-red-500/15 p-3 text-sm text-red-300">{openItemData.err}</p>
            ) : !openItemData.reveal ? (
              <div className="mt-4 h-32 animate-pulse rounded-2xl bg-[var(--vault-bg)]" />
            ) : (
              <div className="mt-5 space-y-4">
                <div className="space-y-2.5">
                  <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-[var(--vault-accent)]">
                    <ShieldCheck className="h-4 w-4" /> Deliverables
                  </p>
                  {credRow("Account Email", "email", openItemData.reveal.credentials.email)}
                  {credRow("Username", "username", openItemData.reveal.credentials.username)}
                  {credRow("Password", "password", openItemData.reveal.credentials.password)}
                  {credRow("License / Access Key", "accessKey", openItemData.reveal.credentials.accessKey)}
                  {credRow("Access Credentials", "raw", openItemData.reveal.credentials.raw)}
                  {openItemData.reveal.credentials.notes && (
                    <p className="text-xs text-[#A5B5A9]">Note: {openItemData.reveal.credentials.notes}</p>
                  )}
                </div>

                {(openItemData.reveal.instructionsHtml || openItemData.reveal.instructions) && (
                  <div className="rounded-2xl border border-white/10 bg-[var(--vault-bg)]/70 p-3.5 text-sm">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-[#A5B5A9]">
                      <Info className="h-3.5 w-3.5 text-[var(--vault-accent)]" /> Delivery Instructions
                    </p>
                    {openItemData.reveal.instructionsHtml ? (
                      <div
                        className="mt-2 space-y-1.5 text-sm leading-relaxed text-white/90 [&_a]:text-[var(--vault-accent)] [&_a]:underline [&_code]:rounded [&_code]:bg-white/10 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-sm [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-medium [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
                        dangerouslySetInnerHTML={{ __html: openItemData.reveal.instructionsHtml }}
                      />
                    ) : (
                      <p className="mt-1 text-sm text-white/90">{openItemData.reveal.instructions}</p>
                    )}
                  </div>
                )}

                {openItemData.reveal.notices && (
                  <div className="rounded-2xl border border-amber-400/20 bg-amber-500/10 p-3.5 text-sm text-amber-200">
                    <p className="flex items-center gap-1.5 text-xs font-medium">
                      <AlertTriangle className="h-3.5 w-3.5" /> Important Notice
                    </p>
                    <p className="mt-1 text-xs">{openItemData.reveal.notices}</p>
                  </div>
                )}

                <div className="flex flex-wrap gap-3 text-xs text-[#A5B5A9]">
                  <span>Delivery: <strong className="capitalize text-white">{openItemData.reveal.deliveryStatus}</strong></span>
                  {openItemData.reveal.assignedAt && (
                    <span>Assigned: {new Date(openItemData.reveal.assignedAt).toLocaleString()}</span>
                  )}
                  {openItemData.reveal.expiresAt && (
                    <span>Expires: {new Date(openItemData.reveal.expiresAt).toLocaleDateString()}</span>
                  )}
                </div>

                {openItemData.note && (
                  <p
                    className={`rounded-xl px-3.5 py-2.5 text-sm ${
                      openItemData.noteErr ? "bg-red-500/15 text-red-300" : "bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]"
                    }`}
                  >
                    {openItemData.note}
                  </p>
                )}

                {/* Account Management Options */}
                <div className="space-y-3 border-t border-white/10 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A5B5A9]">
                    <span>Account Management</span>
                    <span>
                      Remaining today:{" "}
                      <strong className="text-[var(--vault-accent)]">
                        {openItemData.reveal.remaining}/{openItemData.reveal.dailyLimit}
                      </strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2.5">
                    <input
                      value={replaceReason}
                      onChange={(e) => setReplaceReason(e.target.value)}
                      placeholder="Optional reason (e.g., login stopped working)"
                      className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[var(--vault-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--vault-accent)]"
                    />
                    <button
                      type="button"
                      disabled={replacing || openItemData.reveal.remaining <= 0}
                      onClick={handleReplace}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-sm font-medium transition hover:bg-white/5 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-4 w-4 ${replacing ? "animate-spin" : ""}`} />
                      Get Different Account
                    </button>
                    {openItemData.reveal.transferable && (
                      <button
                        type="button"
                        onClick={() => setShowTransfer((s) => !s)}
                        className="inline-flex items-center gap-2 rounded-xl border border-[var(--vault-accent)]/40 px-4 py-2 text-sm font-medium text-[var(--vault-accent)] transition hover:bg-[var(--vault-accent)]/10"
                      >
                        <Send className="h-4 w-4" /> Transfer
                      </button>
                    )}
                  </div>

                  {showTransfer && openItemData.reveal.transferable && (
                    <form
                      onSubmit={handleTransfer}
                      className="space-y-3 rounded-2xl border border-white/10 bg-[var(--vault-bg)] p-4"
                    >
                      <p className="text-xs text-[#A5B5A9]">
                        {openItemData.reveal.transferRules ||
                          "Transfer this product entitlement to another registered user."}
                      </p>
                      <input
                        required
                        value={transferRecipient}
                        onChange={(e) => setTransferRecipient(e.target.value)}
                        placeholder="Recipient username or email"
                        className="w-full rounded-xl border border-white/10 bg-[var(--vault-secondary)] px-3 py-2 text-sm outline-none focus:border-[var(--vault-accent)]"
                      />
                      <input
                        value={transferNote}
                        onChange={(e) => setTransferNote(e.target.value)}
                        placeholder="Optional note"
                        className="w-full rounded-xl border border-white/10 bg-[var(--vault-secondary)] px-3 py-2 text-sm outline-none focus:border-[var(--vault-accent)]"
                      />
                      <button
                        disabled={transferring}
                        className="rounded-xl bg-[var(--vault-accent)] px-4 py-2 text-sm font-semibold text-[#071B10] transition hover:brightness-110 disabled:opacity-50"
                      >
                        {transferring ? "Transferring…" : "Confirm Transfer"}
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
