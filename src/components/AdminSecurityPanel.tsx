"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, Lock, Smartphone, BellRing, Copy, Check } from "lucide-react";

type Props = {
  api: (path: string, body?: unknown) => Promise<any>;
  inp: string;
  card: string;
  btn: string;
  ghost: string;
};

type SecurityStatus = {
  email: string;
  allowedEmail: string;
  totpEnabled: boolean;
  backupCodesRemaining: number;
  webhookConfigured: boolean;
  webhookSource: "db" | "env" | null;
  webhookMasked: string | null;
};

export default function AdminSecurityPanel({ api, inp, card, btn, ghost }: Props) {
  const [sec, setSec] = useState<SecurityStatus | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Password Change state
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwBusy, setPwBusy] = useState(false);

  // 2FA Setup / Disable state
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [manualKey, setManualKey] = useState("");
  const [tfaPassword, setTfaPassword] = useState("");
  const [tfaCode, setTfaCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [tfaBusy, setTfaBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);

  // Discord Webhook state
  const [webhookInput, setWebhookInput] = useState("");
  const [whBusy, setWhBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api("security");
      setSec(d);
    } catch (e: unknown) {
      setErr((e as Error).message);
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  function flash(okMsg: string) {
    setErr("");
    setMsg(okMsg);
  }

  function flashErr(e: unknown) {
    setMsg("");
    setErr((e as Error)?.message || "Action failed");
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPw !== confirmPw) {
      flashErr(new Error("New passwords do not match."));
      return;
    }
    setPwBusy(true);
    try {
      await api("security/password", { currentPassword: curPw, newPassword: newPw });
      setCurPw("");
      setNewPw("");
      setConfirmPw("");
      flash("Admin password updated and other sessions signed out.");
    } catch (e) {
      flashErr(e);
    } finally {
      setPwBusy(false);
    }
  }

  async function handleSetup2fa() {
    setTfaBusy(true);
    try {
      const d = await api("security/2fa/setup", {});
      setQrDataUrl(d.qrDataUrl);
      setManualKey(d.manualKey);
      setBackupCodes(null);
      setErr("");
    } catch (e) {
      flashErr(e);
    } finally {
      setTfaBusy(false);
    }
  }

  async function handleEnable2fa(e: React.FormEvent) {
    e.preventDefault();
    setTfaBusy(true);
    try {
      const d = await api("security/2fa/enable", { password: tfaPassword, code: tfaCode });
      setBackupCodes(d.backupCodes ?? []);
      setQrDataUrl("");
      setManualKey("");
      setTfaPassword("");
      setTfaCode("");
      await load();
      flash("Two-Factor Authentication enabled! Save your 8 backup codes below.");
    } catch (e) {
      flashErr(e);
    } finally {
      setTfaBusy(false);
    }
  }

  async function handleDisable2fa(e: React.FormEvent) {
    e.preventDefault();
    setTfaBusy(true);
    try {
      await api("security/2fa/disable", { password: tfaPassword, code: tfaCode });
      setTfaPassword("");
      setTfaCode("");
      setBackupCodes(null);
      await load();
      flash("Two-Factor Authentication disabled.");
    } catch (e) {
      flashErr(e);
    } finally {
      setTfaBusy(false);
    }
  }

  async function handleSaveWebhook(clear = false) {
    setWhBusy(true);
    try {
      await api("security/webhook", { webhookUrl: clear ? "" : webhookInput });
      if (clear) setWebhookInput("");
      await load();
      flash(clear ? "Discord security webhook cleared." : "Discord security webhook saved and verified.");
    } catch (e) {
      flashErr(e);
    } finally {
      setWhBusy(false);
    }
  }

  async function handleTestWebhook() {
    setWhBusy(true);
    try {
      await api("security/webhook/test", {});
      flash("Test security alert posted to your Discord channel.");
    } catch (e) {
      flashErr(e);
    } finally {
      setWhBusy(false);
    }
  }

  return (
    <div className={`${card} space-y-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ecedec] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#151717] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-semibold text-[#151717]">Admin Panel Security</h2>
            <p className="text-xs text-[#6b7280]">
              Single-email access lock, password management, 2FA authenticator, and Discord alerts.
            </p>
          </div>
        </div>
        {sec && (
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            Locked to: {sec.allowedEmail}
          </span>
        )}
      </div>

      {msg && (
        <p className="rounded-[10px] border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
          {msg}
        </p>
      )}
      {err && (
        <p className="rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{err}</p>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* 1. Change Admin Password */}
        <form onSubmit={handleChangePassword} className="space-y-3 rounded-xl border border-[#ecedec] bg-[#fafafa] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#151717]">
            <Lock className="h-4 w-4 text-[#2d79f3]" />
            <span>Change Admin Password</span>
          </div>
          <p className="text-xs text-[#6b7280]">
            Minimum 12 characters. Updating signs out any other logged-in devices immediately.
          </p>
          <input
            type="password"
            required
            placeholder="Current password"
            value={curPw}
            onChange={(e) => setCurPw(e.target.value)}
            className={`${inp} w-full`}
          />
          <input
            type="password"
            required
            minLength={12}
            placeholder="New strong password (12+ characters)"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            className={`${inp} w-full`}
          />
          <input
            type="password"
            required
            minLength={12}
            placeholder="Confirm new password"
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
            className={`${inp} w-full`}
          />
          <button type="submit" disabled={pwBusy} className={btn}>
            {pwBusy ? "Updating…" : "Update Admin Password"}
          </button>
        </form>

        {/* 2. Two-Factor Authentication (TOTP) */}
        <div className="space-y-3 rounded-xl border border-[#ecedec] bg-[#fafafa] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#151717]">
              <Smartphone className="h-4 w-4 text-[#2d79f3]" />
              <span>Two-Factor Auth (2FA)</span>
            </div>
            {sec && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  sec.totpEnabled
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {sec.totpEnabled ? `Enabled (${sec.backupCodesRemaining} backup codes left)` : "Not Enabled"}
              </span>
            )}
          </div>

          {backupCodes && (
            <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <div className="flex items-center justify-between">
                <strong>Save Your One-Time Backup Codes</strong>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(backupCodes.join("\n")).catch(() => {});
                    setCopiedCodes(true);
                    setTimeout(() => setCopiedCodes(false), 1500);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2 py-0.5 font-medium"
                >
                  {copiedCodes ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedCodes ? "Copied" : "Copy All"}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-xs font-semibold">
                {backupCodes.map((c) => (
                  <span key={c} className="rounded bg-white px-2 py-1 text-center">
                    {c}
                  </span>
                ))}
              </div>
            </div>
          )}

          {!sec?.totpEnabled ? (
            !qrDataUrl ? (
              <div className="space-y-2.5">
                <p className="text-xs text-[#6b7280]">
                  Protect <strong className="text-[#151717]">{sec?.allowedEmail}</strong> with a 6-digit code from
                  Google Authenticator, Authy, or 1Password.
                </p>
                <button type="button" disabled={tfaBusy} onClick={handleSetup2fa} className={btn}>
                  {tfaBusy ? "Generating…" : "Set Up 2FA Authenticator"}
                </button>
              </div>
            ) : (
              <form onSubmit={handleEnable2fa} className="space-y-3">
                <div className="flex flex-wrap items-center gap-4">
                  <img
                    src={qrDataUrl}
                    alt="Admin 2FA QR Code"
                    className="h-32 w-32 rounded-xl border border-[#ecedec] bg-white p-1"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                    <p className="font-medium text-[#151717]">1. Scan QR in Authenticator App</p>
                    <p className="text-[#6b7280]">Or enter manual key:</p>
                    <div className="flex items-center gap-1.5">
                      <code className="truncate rounded border border-[#ecedec] bg-white px-2 py-1 font-mono text-[11px] text-[#151717]">
                        {manualKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(manualKey).catch(() => {});
                          setCopiedKey(true);
                          setTimeout(() => setCopiedKey(false), 1500);
                        }}
                        className="rounded border border-[#ecedec] bg-white p-1.5 hover:bg-zinc-100"
                        title="Copy key"
                      >
                        {copiedKey ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>
                <input
                  type="password"
                  required
                  placeholder="Confirm admin password"
                  value={tfaPassword}
                  onChange={(e) => setTfaPassword(e.target.value)}
                  className={`${inp} w-full`}
                />
                <input
                  type="text"
                  required
                  maxLength={6}
                  placeholder="Enter 6-digit code from app"
                  value={tfaCode}
                  onChange={(e) => setTfaCode(e.target.value)}
                  className={`${inp} w-full font-mono tracking-widest`}
                />
                <div className="flex gap-2">
                  <button type="submit" disabled={tfaBusy} className={btn}>
                    {tfaBusy ? "Verifying…" : "Verify & Enable 2FA"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQrDataUrl("");
                      setManualKey("");
                    }}
                    className={ghost}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )
          ) : (
            <form onSubmit={handleDisable2fa} className="space-y-2.5">
              <p className="text-xs text-[#6b7280]">
                2FA is active. Enter your password and a 6-digit authenticator (or backup) code only if you need to
                disable it.
              </p>
              <input
                type="password"
                required
                placeholder="Admin password"
                value={tfaPassword}
                onChange={(e) => setTfaPassword(e.target.value)}
                className={`${inp} w-full`}
              />
              <input
                type="text"
                required
                placeholder="6-digit 2FA or backup code"
                value={tfaCode}
                onChange={(e) => setTfaCode(e.target.value)}
                className={`${inp} w-full font-mono`}
              />
              <button
                type="submit"
                disabled={tfaBusy}
                className="h-[42px] rounded-[10px] border border-red-200 bg-red-50 px-4 text-sm font-medium text-red-700 transition hover:bg-red-100"
              >
                {tfaBusy ? "Disabling…" : "Disable 2FA"}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* 3. Discord Security Alerts */}
      <div className="space-y-3 rounded-xl border border-[#ecedec] bg-[#fafafa] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#151717]">
            <BellRing className="h-4 w-4 text-[#2d79f3]" />
            <span>Discord Security Alerts</span>
          </div>
          {sec && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                sec.webhookConfigured ? "bg-emerald-100 text-emerald-700" : "bg-zinc-200 text-zinc-700"
              }`}
            >
              {sec.webhookConfigured ? `Active (${sec.webhookMasked})` : "Not Configured"}
            </span>
          )}
        </div>
        <p className="text-xs text-[#6b7280]">
          Receive instant alerts in a private Discord channel on every admin login, blocked/failed attempt, password/2FA
          change, bulk stock delete, or DB backup export.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            type="url"
            placeholder="https://discord.com/api/webhooks/..."
            value={webhookInput}
            onChange={(e) => setWebhookInput(e.target.value)}
            className={`${inp} min-w-[240px] flex-1`}
          />
          <button type="button" disabled={whBusy || !webhookInput.trim()} onClick={() => handleSaveWebhook(false)} className={btn}>
            Save Webhook
          </button>
          {sec?.webhookConfigured && (
            <>
              <button type="button" disabled={whBusy} onClick={handleTestWebhook} className={ghost}>
                Test Alert
              </button>
              <button type="button" disabled={whBusy} onClick={() => handleSaveWebhook(true)} className={ghost}>
                Clear
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
