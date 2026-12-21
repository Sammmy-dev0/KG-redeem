"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Shield, Trash2, Smartphone, Copy, Check } from "lucide-react";
import { formatCustomerTimestamp, getLocalTzAbbreviation } from "@/lib/timeDisplay";

const card =
  "rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] shadow-xl shadow-black/30";
const inp =
  "w-full rounded-xl border border-white/10 bg-[var(--vault-bg)] px-4 py-3 text-sm text-[#F5F7F5] outline-none focus:border-[var(--vault-accent)] focus:ring-2 focus:ring-[var(--vault-accent)]/30";
const fmtDate = (d: string) => formatCustomerTimestamp(d).display;

export function Marketplace() {
  const [items, setItems] = useState<any[] | null>(null);
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    fetch("/api/products", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setItems(d.products ?? []));
  }, []);

  const cats = [...new Set((items ?? []).map((p) => p.category).filter(Boolean))] as string[];
  const shown = (items ?? []).filter(
    (p) =>
      (!cat || p.category === cat) &&
      (!q || p.name.toLowerCase().includes(q.toLowerCase()) || (p.description ?? "").toLowerCase().includes(q.toLowerCase()))
  );

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 pb-20 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Available Products</h1>
          <p className="mt-1 text-sm text-[#A5B5A9]">Authorized digital products ready for instant key redemption.</p>
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search products…"
          className="w-full rounded-xl border border-white/10 bg-[var(--vault-bg)] px-4 py-2.5 text-sm outline-none focus:border-[var(--vault-accent)] sm:w-64"
        />
      </div>

      {cats.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {["", ...cats].map((c) => (
            <button
              key={c}
              onClick={() => setCat(c)}
              className={`rounded-full px-4 py-1.5 text-sm transition ${
                cat === c
                  ? "bg-[var(--vault-accent)] font-semibold text-[#071B10]"
                  : "border border-white/15 text-[#A5B5A9] hover:text-white"
              }`}
            >
              {c || "All"}
            </button>
          ))}
        </div>
      )}

      {items === null ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-56 animate-pulse rounded-3xl bg-[var(--vault-card)]/60" />
          ))}
        </div>
      ) : !shown.length ? (
        <p className={`${card} p-8 text-center text-[#A5B5A9]`}>No matching products listed right now.</p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((p) => (
            <div key={p.id} className={`${card} flex flex-col p-6 transition hover:-translate-y-0.5`}>
              <div className="flex items-center gap-3.5">
                {p.logo_url ? (
                  <img src={p.logo_url} alt="" className="h-12 w-12 rounded-xl object-cover" />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--vault-accent)]/15 text-xl font-bold text-[var(--vault-accent)]">
                    {p.name[0]}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate font-semibold text-white">{p.name}</p>
                  <p className="text-xs text-[#A5B5A9]">{p.category || "Digital Product"}</p>
                </div>
              </div>
              <p className="mt-3 flex-1 text-sm text-[#A5B5A9]">{p.description}</p>
              <div className="mt-5 flex flex-wrap items-center gap-2 text-sm">
                <span
                  className={`rounded-full px-2.5 py-1 text-xs ${
                    p.in_stock ? "bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]" : "bg-red-500/15 text-red-300"
                  }`}
                >
                  {p.in_stock ? "In stock" : "Out of stock"}
                </span>
                <div className="ml-auto flex items-center gap-2">
                  {p.purchase_url &&
                    (p.purchase_url.startsWith("/") ? (
                      <Link
                        href={p.purchase_url}
                        className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white transition hover:border-[var(--vault-accent)]/60"
                      >
                        Buy Key ↗
                      </Link>
                    ) : (
                      <a
                        href={p.purchase_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white transition hover:border-[var(--vault-accent)]/60"
                      >
                        Buy Key ↗
                      </a>
                    ))}
                  {p.in_stock ? (
                    <Link
                      href="/dashboard/redeem"
                      className="rounded-xl bg-[var(--vault-accent)] px-4 py-2 text-xs font-semibold text-[#071B10] transition hover:brightness-110"
                    >
                      Redeem Key
                    </Link>
                  ) : (
                    <span className="rounded-xl border border-white/10 px-4 py-2 text-xs text-[#A5B5A9]">
                      Unavailable
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

export function Orders() {
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => {
    fetch("/api/orders", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setRows(d.orders ?? []));
  }, []);

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 pb-20 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-3xl font-semibold">Order History</h1>
        {rows && (
          <p className="text-xs text-[#A5B5A9]">
            All dates and times shown in your local timezone ({getLocalTzAbbreviation()})
          </p>
        )}
      </div>
      {rows === null ? (
        <div className="h-36 animate-pulse rounded-3xl bg-[var(--vault-card)]/60" />
      ) : !rows.length ? (
        <p className={`${card} p-8 text-center text-[#A5B5A9]`}>No orders yet. Redeem a key and it appears here.</p>
      ) : (
        <div className={`${card} overflow-x-auto p-3`}>
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-[#A5B5A9]">
              <tr>
                <th className="p-3">Order ID</th>
                <th className="p-3">Date</th>
                <th className="p-3">Product</th>
                <th className="p-3">Key Ref</th>
                <th className="p-3">Status</th>
                <th className="p-3">Replacements</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} className="border-t border-white/5">
                  <td className="p-3 font-mono text-xs text-[#A5B5A9]">{o.id.slice(0, 8)}</td>
                  <td className="p-3" title={formatCustomerTimestamp(o.created_at).localFull}>
                    {formatCustomerTimestamp(o.created_at).display}
                  </td>
                  <td className="p-3 font-medium text-white">{o.name}</td>
                  <td className="p-3 font-mono text-xs">{o.key_tail ? `••••-${o.key_tail}` : "Transfer"}</td>
                  <td className="p-3">
                    <span className="rounded-full bg-[var(--vault-accent)]/15 px-2.5 py-1 text-xs capitalize text-[var(--vault-accent)]">
                      {o.delivery_status}
                    </span>
                  </td>
                  <td className="p-3 text-xs text-[#A5B5A9]">
                    {o.replacements}
                    {o.replacement_history?.length ? (
                      <div className="mt-1 space-y-0.5 text-[11px]">
                        {o.replacement_history.slice(0, 3).map((rh: any, idx: number) => (
                          <p key={idx}>
                            {fmtDate(rh.created_at)}
                            {rh.reason ? ` — ${rh.reason}` : ""}
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

export function Settings({ username, email, reset }: { username: string; email: string; reset: boolean }) {
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [code, setCode] = useState("");
  const [sessions, setSessions] = useState<any[]>([]);
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [manualKey, setManualKey] = useState("");
  const [tfaProof, setTfaProof] = useState("");
  const [tfaCode, setTfaCode] = useState("");
  const [tfaBusy, setTfaBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  const loadSessions = useCallback(() => {
    fetch("/api/account", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setSessions(d.sessions ?? []);
        setTotpEnabled(Boolean(d.totpEnabled));
      })
      .catch(() => {});
  }, []);

  async function start2faSetup() {
    setMsg(null);
    setTfaBusy(true);
    const r = await fetch("/api/account/2fa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "setup" }),
    });
    const d = await r.json().catch(() => ({}));
    setTfaBusy(false);
    if (!r.ok) {
      setMsg({ ok: false, t: d.error ?? "Could not start 2FA setup." });
      return;
    }
    setQrDataUrl(d.qrDataUrl);
    setManualKey(d.manualKey);
  }

  async function submit2fa(action: "enable" | "disable", e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setTfaBusy(true);
    const r = await fetch("/api/account/2fa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, proof: tfaProof, code: tfaCode }),
    });
    const d = await r.json().catch(() => ({}));
    setTfaBusy(false);
    if (!r.ok) {
      setMsg({ ok: false, t: d.error ?? "2FA update failed." });
      return;
    }
    setQrDataUrl("");
    setManualKey("");
    setTfaProof("");
    setTfaCode("");
    setMsg({
      ok: true,
      t: action === "enable" ? "Two-Factor Auth (2FA) enabled." : "Two-Factor Auth (2FA) disabled.",
    });
    loadSessions();
  }

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  async function postAction(payload: object, form?: HTMLFormElement) {
    setMsg(null);
    setCode("");
    const r = await fetch("/api/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsg({ ok: false, t: d.error ?? "Something went wrong." });
      return;
    }
    form?.reset();
    setMsg({ ok: true, t: "Updated successfully." });
    if (d.recoveryCode) setCode(d.recoveryCode);
    loadSessions();
  }

  return (
    <main className="mx-auto w-full max-w-6xl space-y-5 overflow-x-hidden px-4 pb-20 sm:px-6">
      <h1 className="text-2xl font-semibold sm:text-3xl">Account Settings</h1>
      <div className={`${card} flex flex-col gap-1.5 p-4 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-8 sm:gap-y-2 sm:p-5`}>
        <p className="min-w-0">
          <span className="text-[#A5B5A9]">Username: </span>
          <strong className="break-all text-white">{username}</strong>
        </p>
        <p className="min-w-0">
          <span className="text-[#A5B5A9]">Email: </span>
          <strong className="break-all text-white">{email}</strong>
        </p>
      </div>

      {reset && (
        <p className="rounded-2xl bg-[var(--vault-accent)]/15 px-4 py-3 text-sm text-[var(--vault-accent)]">
          You signed in with your recovery code. Set a new password below by entering your recovery code as confirmation.
        </p>
      )}

      {msg && (
        <p
          role="status"
          className={`rounded-xl px-4 py-2.5 text-sm ${
            msg.ok ? "bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]" : "bg-red-500/15 text-red-300"
          }`}
        >
          {msg.t}
        </p>
      )}

      {code && (
        <div className={`${card} space-y-2 p-5`}>
          <p className="text-sm text-[#A5B5A9]">Your new 24-character recovery code. Shown once—save it securely now.</p>
          <p className="select-all break-all rounded-xl border border-[var(--vault-accent)]/40 bg-[var(--vault-bg)] p-4 text-center font-mono text-base tracking-wider text-[var(--vault-accent)]">
            {code}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 md:items-start">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            postAction({ action: "change-password", proof: f.proof, newPassword: f.newPassword }, e.currentTarget);
          }}
          className={`${card} min-w-0 space-y-3 p-4 sm:p-6`}
        >
          <h2 className="font-semibold">Change Password</h2>
          <input
            name="proof"
            type="password"
            required
            autoComplete="current-password"
            placeholder={reset ? "24-character recovery code" : "Current password or recovery code"}
            className={inp}
          />
          <input
            name="newPassword"
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            placeholder="New password (10+ characters)"
            className={inp}
          />
          <button className="w-full rounded-xl bg-[var(--vault-accent)] px-5 py-2.5 text-sm font-semibold text-[#071B10] transition hover:brightness-110 sm:w-auto">
            Save password
          </button>
          <p className="text-xs text-[#A5B5A9]">Changing your password automatically signs out all other sessions.</p>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            postAction({ action: "regenerate-recovery", password: f.password }, e.currentTarget);
          }}
          className={`${card} min-w-0 space-y-3 p-4 sm:p-6`}
        >
          <h2 className="font-semibold">Regenerate Recovery Code</h2>
          <input
            name="password"
            type="password"
            required
            autoComplete="current-password"
            placeholder="Confirm current password"
            className={inp}
          />
          <button className="w-full rounded-xl border border-white/15 px-5 py-2.5 text-sm transition hover:bg-white/5 sm:w-auto">
            Generate new 24-char code
          </button>
          <p className="text-xs text-[#A5B5A9]">Your previous recovery code will be invalidated immediately.</p>
        </form>

      <div className={`${card} min-w-0 space-y-4 p-4 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold">
            <Smartphone className="h-4 w-4 text-[var(--vault-accent)]" /> Two-Factor Auth (2FA)
          </h2>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              totpEnabled
                ? "bg-[var(--vault-accent)]/20 text-[var(--vault-accent)]"
                : "border border-white/15 bg-white/5 text-[#A5B5A9]"
            }`}
          >
            {totpEnabled ? "Enabled" : "Optional · Off"}
          </span>
        </div>

        {!totpEnabled ? (
          !qrDataUrl ? (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-[#A5B5A9]">
                Add an extra layer of security with an authenticator app (Google Authenticator, Authy, or 1Password).
                If you lose your phone, you can still sign in using your 24-character Recovery Code.
              </p>
              <button
                type="button"
                disabled={tfaBusy}
                onClick={start2faSetup}
                className="w-full rounded-xl bg-[var(--vault-accent)] px-5 py-2.5 text-sm font-semibold text-[#071B10] transition hover:brightness-110 disabled:opacity-50 sm:w-auto"
              >
                {tfaBusy ? "Generating…" : "Enable Two-Factor Auth (2FA)"}
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => submit2fa("enable", e)} className="space-y-3">
              <div className="flex flex-wrap items-center gap-4">
                <img
                  src={qrDataUrl}
                  alt="2FA QR Code"
                  className="h-32 w-32 rounded-xl border border-white/15 bg-white p-1"
                />
                <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                  <p className="font-medium text-white">1. Scan QR in your authenticator app</p>
                  <p className="text-[#A5B5A9]">Or enter this setup key manually:</p>
                  <div className="flex items-center gap-1.5">
                    <code className="truncate rounded-lg border border-white/15 bg-[var(--vault-bg)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--vault-accent)]">
                      {manualKey}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(manualKey).catch(() => {});
                        setCopiedKey(true);
                        setTimeout(() => setCopiedKey(false), 1500);
                      }}
                      className="rounded-lg border border-white/15 bg-[var(--vault-bg)] p-1.5 text-[#A5B5A9] hover:text-white"
                      title="Copy setup key"
                    >
                      {copiedKey ? <Check className="h-4 w-4 text-[var(--vault-accent)]" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
              <input
                type="password"
                required
                value={tfaProof}
                onChange={(e) => setTfaProof(e.target.value)}
                placeholder="Confirm password or 24-char recovery code"
                className={inp}
              />
              <input
                type="text"
                required
                maxLength={6}
                value={tfaCode}
                onChange={(e) => setTfaCode(e.target.value)}
                placeholder="Enter 6-digit code from authenticator app"
                className={`${inp} font-mono tracking-widest`}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={tfaBusy}
                  className="rounded-xl bg-[var(--vault-accent)] px-5 py-2.5 text-sm font-semibold text-[#071B10] transition hover:brightness-110 disabled:opacity-50"
                >
                  {tfaBusy ? "Verifying…" : "Verify & Enable 2FA"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQrDataUrl("");
                    setManualKey("");
                    setTfaProof("");
                    setTfaCode("");
                  }}
                  className="rounded-xl border border-white/15 px-4 py-2.5 text-sm transition hover:bg-white/5"
                >
                  Cancel
                </button>
              </div>
            </form>
          )
        ) : (
          <form onSubmit={(e) => submit2fa("disable", e)} className="space-y-3">
            <p className="text-xs leading-relaxed text-[#A5B5A9]">
              2FA is protecting your account on login. Enter your password + 6-digit authenticator code (or just your
              24-character recovery code if you lost your device) to disable it.
            </p>
            <input
              type="password"
              required
              value={tfaProof}
              onChange={(e) => setTfaProof(e.target.value)}
              placeholder="Current password or 24-char recovery code"
              className={inp}
            />
            <input
              type="text"
              maxLength={6}
              value={tfaCode}
              onChange={(e) => setTfaCode(e.target.value)}
              placeholder="6-digit code (not needed if using recovery code)"
              className={`${inp} font-mono tracking-widest`}
            />
            <button
              type="submit"
              disabled={tfaBusy}
              className="w-full rounded-xl border border-red-400/35 bg-red-500/15 px-5 py-2.5 text-sm font-medium text-red-200 transition hover:bg-red-500/25 disabled:opacity-50 sm:w-auto"
            >
              {tfaBusy ? "Disabling…" : "Disable 2FA"}
            </button>
          </form>
        )}
      </div>

      <div className={`${card} min-w-0 space-y-3 p-4 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold">
            <Shield className="h-4 w-4 text-[var(--vault-accent)]" /> Active Sessions
          </h2>
          {sessions.length > 1 && (
            <button
              type="button"
              onClick={() => postAction({ action: "revoke-other-sessions" })}
              className="rounded-lg border border-white/15 px-3 py-1.5 text-xs hover:bg-white/5"
            >
              Sign out other devices
            </button>
          )}
        </div>
        <div className="divide-y divide-white/5 text-xs">
          {sessions.map((s) => (
            <div key={s.id} className="flex min-w-0 items-center justify-between gap-3 py-2.5">
              <div className="min-w-0 flex-1 overflow-hidden">
                <p className="truncate font-medium text-white">
                  {s.user_agent || "Browser Session"}{" "}
                  {s.current && <span className="ml-1 text-[var(--vault-accent)]">(Current)</span>}
                </p>
                <p className="break-words text-[#A5B5A9]" title={formatCustomerTimestamp(s.created_at).localFull}>
                  IP: {s.ip || "local"} · Started {formatCustomerTimestamp(s.created_at).display}
                </p>
              </div>
              {!s.current && (
                <button
                  type="button"
                  onClick={() => postAction({ action: "revoke-session", sessionId: s.id })}
                  className="rounded-lg p-1.5 text-red-300 hover:bg-red-500/10"
                  aria-label="Revoke session"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
      </div>
    </main>
  );
}

export { default as SupportCenter } from "./SupportCenter";
