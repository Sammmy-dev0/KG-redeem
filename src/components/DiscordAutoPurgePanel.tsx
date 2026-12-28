"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Flame, RefreshCw, Trash2, Upload, Zap } from "lucide-react";

const FIXED_AVATAR_URL = "/images/kg-discord-avatar.jpg";

type PurgeRule = {
  id: string;
  channel_id: string;
  channel_name: string;
  mode: "clone" | "bulk";
  interval_minutes: number;
  title: string;
  description: string;
  accent_color: string;
  thumbnail_url: string | null;
  enabled: boolean;
  last_purged_at: string | null;
  next_purge_at: string | null;
  last_deleted_count: number;
  last_error: string | null;
};

type GuildChannel = { id: string; name: string; type: number };

const INTERVAL_OPTIONS = [
  { minutes: 15, label: "Every 15 Minutes" },
  { minutes: 30, label: "Every 30 Minutes" },
  { minutes: 60, label: "Every 1 Hour" },
  { minutes: 180, label: "Every 3 Hours" },
  { minutes: 360, label: "Every 6 Hours" },
  { minutes: 720, label: "Every 12 Hours" },
  { minutes: 1440, label: "Every 24 Hours" },
] as const;

function formatRelative(iso: string | null, future: boolean): string {
  if (!iso) return future ? "Pending next check" : "Never";
  const diffSec = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 60) return future && diffSec <= 0 ? "Due now" : "just now";
  const mins = Math.round(abs / 60);
  if (mins < 60) return diffSec >= 0 ? `in ${mins} minute${mins === 1 ? "" : "s"}` : `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return diffSec >= 0 ? `in ${hrs} hour${hrs === 1 ? "" : "s"}` : `${hrs} hour${hrs === 1 ? "" : "s"} ago`;
  const days = Math.round(hrs / 24);
  return diffSec >= 0 ? `in ${days} day${days === 1 ? "" : "s"}` : `${days} day${days === 1 ? "" : "s"} ago`;
}

function intervalLabel(mins: number): string {
  return INTERVAL_OPTIONS.find((o) => o.minutes === mins)?.label ?? `Every ${mins} min`;
}

export default function DiscordAutoPurgePanel({
  api,
  uploadImage,
  inp,
  card,
  btn,
  ghost,
}: {
  api: (path: string, body?: unknown) => Promise<any>;
  uploadImage: (file: File) => Promise<string>;
  inp: string;
  card: string;
  btn: string;
  ghost: string;
}) {
  const [rules, setRules] = useState<PurgeRule[]>([]);
  const [guildChannels, setGuildChannels] = useState<GuildChannel[]>([]);
  const [botConnected, setBotConnected] = useState(false);
  const [cronSecret, setCronSecret] = useState("");
  const [baseOrigin, setBaseOrigin] = useState("");
  const [busy, setBusy] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [copiedCron, setCopiedCron] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [channelId, setChannelId] = useState("");
  const [channelName, setChannelName] = useState("");
  const [mode, setMode] = useState<"clone" | "bulk">("clone");
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [title, setTitle] = useState("Automatic Purge");
  const [description, setDescription] = useState(
    "Kami Games Keys cleans chatting channels every hour to maintain a clean environment."
  );
  const [accentColor, setAccentColor] = useState("#E50914");
  const [thumbnailUrl, setThumbnailUrl] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await api("discord/purge");
      setRules(d.rules ?? []);
      setGuildChannels(d.guildChannels ?? []);
      setBotConnected(Boolean(d.botConnected));
      setCronSecret(d.cronSecret ?? "");
      setBaseOrigin(d.baseOrigin ?? "");
    } catch (e: unknown) {
      setMsg({ text: (e as Error)?.message || "Could not load Auto Purge config", err: true });
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const cronUrl = useMemo(() => {
    const origin = baseOrigin || (typeof window !== "undefined" ? window.location.origin : "");
    return cronSecret ? `${origin}/api/discord/purge-cron?secret=${cronSecret}` : "";
  }, [baseOrigin, cronSecret]);

  function resetForm() {
    setEditingId(null);
    setChannelId("");
    setChannelName("");
    setMode("clone");
    setIntervalMinutes(60);
    setTitle("Automatic Purge");
    setDescription("Kami Games Keys cleans chatting channels every hour to maintain a clean environment.");
    setAccentColor("#E50914");
    setThumbnailUrl("");
  }

  function startEdit(r: PurgeRule) {
    setEditingId(r.id);
    setChannelId(r.channel_id);
    setChannelName(r.channel_name);
    setMode(r.mode);
    setIntervalMinutes(r.interval_minutes);
    setTitle(r.title);
    setDescription(r.description);
    setAccentColor(r.accent_color || "#E50914");
    setThumbnailUrl(r.thumbnail_url || "");
  }

  async function saveRule(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api("discord/purge/save", {
        ...(editingId ? { id: editingId } : {}),
        channel_id: channelId.trim(),
        channel_name: channelName.trim(),
        mode,
        interval_minutes: intervalMinutes,
        title: title.trim() || "Automatic Purge",
        description: description.trim(),
        accent_color: accentColor,
        thumbnail_url: thumbnailUrl.trim() || null,
        enabled: true,
      });
      setMsg({ text: editingId ? "Auto-purge rule updated." : "Auto-purge rule saved and scheduled!" });
      resetForm();
      await load();
    } catch (err: unknown) {
      setMsg({ text: (err as Error)?.message || "Could not save rule", err: true });
    } finally {
      setBusy(false);
    }
  }

  async function runNow(rule: PurgeRule) {
    if (runningId) return;
    setRunningId(rule.id);
    setMsg(null);
    try {
      const res = await api("discord/purge/run", { id: rule.id });
      const deletedNote =
        res?.result?.deletedCount === -1
          ? "channel cloned & wiped 100%"
          : `${res?.result?.deletedCount ?? 0} message(s) deleted`;
      setMsg({
        text: `Purged ${res?.result?.channelName || rule.channel_id} (${deletedNote}) & posted Automatic Purge embed.`,
      });
      await load();
    } catch (err: unknown) {
      setMsg({ text: (err as Error)?.message || "Purge failed", err: true });
      await load();
    } finally {
      setRunningId(null);
    }
  }

  async function toggleRule(rule: PurgeRule) {
    setMsg(null);
    try {
      await api("discord/purge/toggle", { id: rule.id, enabled: !rule.enabled });
      await load();
    } catch (err: unknown) {
      setMsg({ text: (err as Error)?.message || "Toggle failed", err: true });
    }
  }

  async function deleteRule(rule: PurgeRule) {
    setMsg(null);
    try {
      await api("discord/purge/delete", { id: rule.id });
      if (editingId === rule.id) resetForm();
      setMsg({ text: `Removed auto-purge for ${rule.channel_name || rule.channel_id}.` });
      await load();
    } catch (err: unknown) {
      setMsg({ text: (err as Error)?.message || "Delete failed", err: true });
    }
  }

  async function rotateSecret() {
    setBusy(true);
    setMsg(null);
    try {
      const d = await api("discord/purge/rotate-secret", {});
      if (d?.cronSecret) setCronSecret(d.cronSecret);
      setMsg({ text: "Cron secret rotated. Update your scheduler with the new URL." });
    } catch (err: unknown) {
      setMsg({ text: (err as Error)?.message || "Could not rotate secret", err: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleThumbUpload(file: File) {
    setUploading(true);
    try {
      const url = await uploadImage(file);
      setThumbnailUrl(url);
    } catch (err: unknown) {
      setMsg({ text: (err as Error)?.message || "Upload failed", err: true });
    } finally {
      setUploading(false);
    }
  }

  const previewNextLabel =
    intervalMinutes === 60
      ? "in 59 minutes"
      : intervalMinutes < 60
      ? `in ${intervalMinutes} minutes`
      : `in ${Math.round(intervalMinutes / 60)} hour${intervalMinutes === 60 ? "" : "s"}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-[#151717]">
            <Flame className="h-6 w-6 text-red-500" /> Discord Auto Purge
          </h1>
          <p className="text-sm text-[#6b7280]">
            Automatically nuke or bulk-purge chatting channels on a schedule and post a live countdown embed.
          </p>
        </div>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
            botConnected
              ? "border-emerald-300 bg-emerald-100 text-emerald-800"
              : "border-amber-300 bg-amber-100 text-amber-800"
          }`}
        >
          {botConnected ? "● Bot Connected" : "Set Bot Token in Discord Tickets"}
        </span>
      </div>

      {msg && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            msg.err ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* LEFT COLUMN */}
        <div className="space-y-5 xl:col-span-7">
          {/* Hourly Cron Scheduler Endpoint */}
          <div className={`${card} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#151717]">
                ⏱ Hourly Auto-Scheduler (Cron URL)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!cronUrl) return;
                    navigator.clipboard?.writeText(cronUrl);
                    setCopiedCron(true);
                    setTimeout(() => setCopiedCron(false), 2000);
                  }}
                  className={`${ghost} inline-flex items-center gap-1.5 text-xs`}
                >
                  {copiedCron ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCron ? "Copied!" : "Copy Cron URL"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={rotateSecret}
                  className={`${ghost} text-xs`}
                >
                  Rotate Secret
                </button>
              </div>
            </div>
            <input
              readOnly
              value={cronUrl}
              onClick={(e) => (e.currentTarget as HTMLInputElement).select()}
              className={`${inp} w-full font-mono text-[11px]`}
            />
            <p className="text-xs text-[#6b7280]">
              Point any free cron scheduler (e.g. <strong>cron-job.org</strong> every 15 minutes) at this URL so hourly
              and custom purges run automatically even on Vercel Hobby.
            </p>
          </div>

          {/* Add / Edit Form */}
          <form onSubmit={saveRule} className={`${card} space-y-4`}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#151717]">
                {editingId ? "Edit Auto-Purge Rule" : "➕ Add Purge Channel"}
              </h2>
              {editingId && (
                <button type="button" onClick={resetForm} className={`${ghost} text-xs`}>
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {guildChannels.length > 0 && (
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-xs font-semibold text-[#6b7280]">
                    Pick Discord Channel (from connected server)
                  </span>
                  <select
                    value={guildChannels.some((c) => c.id === channelId) ? channelId : ""}
                    onChange={(e) => {
                      const picked = guildChannels.find((c) => c.id === e.target.value);
                      if (picked) {
                        setChannelId(picked.id);
                        setChannelName(`#${picked.name}`);
                      }
                    }}
                    className={`${inp} w-full`}
                  >
                    <option value="">Choose a channel or enter Channel ID manually below…</option>
                    {guildChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name} ({c.id})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Discord Channel ID</span>
                <input
                  required
                  value={channelId}
                  onChange={(e) => setChannelId(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="1384473347701604402"
                  className={`${inp} w-full font-mono text-xs`}
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Channel Label (optional)</span>
                <input
                  value={channelName}
                  onChange={(e) => setChannelName(e.target.value)}
                  placeholder="#general-chat"
                  className={`${inp} w-full`}
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Purge Interval</span>
                <select
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                  className={`${inp} w-full`}
                >
                  {INTERVAL_OPTIONS.map((o) => (
                    <option key={o.minutes} value={o.minutes}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Accent Side Color</span>
                <div className="flex h-[42px] items-center gap-2 rounded-[10px] border-[1.5px] border-[#ecedec] px-2.5">
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                    className="h-7 w-9 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="font-mono text-xs text-[#6b7280]">{accentColor.toUpperCase()}</span>
                </div>
              </label>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-[#6b7280]">Purge Mode</span>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setMode("clone")}
                  className={`rounded-xl border p-3 text-left transition ${
                    mode === "clone"
                      ? "border-[#2d79f3] bg-[#2d79f3]/10 ring-1 ring-[#2d79f3]/40"
                      : "border-[#ecedec] bg-[#fafafa] hover:border-[#2d79f3]/40"
                  }`}
                >
                  <p className="text-xs font-bold text-[#151717]">☢️ Clone &amp; Nuke</p>
                  <p className="mt-0.5 text-[11px] text-[#6b7280]">
                    Clones permissions &amp; deletes old channel (wipes 100% of history).
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setMode("bulk")}
                  className={`rounded-xl border p-3 text-left transition ${
                    mode === "bulk"
                      ? "border-[#2d79f3] bg-[#2d79f3]/10 ring-1 ring-[#2d79f3]/40"
                      : "border-[#ecedec] bg-[#fafafa] hover:border-[#2d79f3]/40"
                  }`}
                >
                  <p className="text-xs font-bold text-[#151717]">🧹 Bulk Delete Messages</p>
                  <p className="mt-0.5 text-[11px] text-[#6b7280]">
                    Clears recent messages (&lt;14d) while keeping the same Channel ID.
                  </p>
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Embed Title</span>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Automatic Purge"
                  className={`${inp} w-full`}
                />
              </label>

              <div className="space-y-1">
                <span className="block text-xs font-semibold text-[#6b7280]">Thumbnail Image (optional)</span>
                <div className="flex gap-1.5">
                  <input
                    value={thumbnailUrl}
                    onChange={(e) => setThumbnailUrl(e.target.value)}
                    placeholder="Uses KG avatar by default"
                    className={`${inp} min-w-0 flex-1 text-xs`}
                  />
                  <label className={`${ghost} inline-flex cursor-pointer items-center gap-1 whitespace-nowrap text-xs`}>
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? "…" : "Upload"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleThumbUpload(f);
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Embed Message</span>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-[10px] border-[1.5px] border-[#ecedec] bg-white p-2.5 text-xs outline-none focus:border-[#2d79f3]"
              />
            </label>

            <div className="flex justify-end">
              <button type="submit" disabled={busy} className={btn}>
                {busy ? "Saving…" : editingId ? "Save Changes" : "+ Add Purge Channel"}
              </button>
            </div>
          </form>

          {/* Configured Channels List */}
          <div className={`${card} space-y-3`}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#151717]">Configured Purge Channels ({rules.length})</h2>
              <button type="button" onClick={load} className={`${ghost} inline-flex items-center gap-1 text-xs`}>
                <RefreshCw className="h-3 w-3" /> Refresh
              </button>
            </div>

            {rules.length === 0 ? (
              <p className="rounded-xl border border-[#ecedec] bg-[#fafafa] px-4 py-5 text-center text-xs text-[#6b7280]">
                No auto-purge channels yet. Add a channel above to schedule automatic purges.
              </p>
            ) : (
              <div className="space-y-2.5">
                {rules.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ecedec] bg-[#fafafa] p-3.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#151717]">
                          {r.channel_name || r.channel_id}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            r.enabled ? "bg-emerald-100 text-emerald-700" : "bg-zinc-100 text-zinc-600"
                          }`}
                        >
                          {r.enabled ? "Active" : "Paused"}
                        </span>
                        <span className="text-[11px] font-medium text-[#2d79f3]">
                          {intervalLabel(r.interval_minutes)} · {r.mode === "clone" ? "Clone & Nuke" : "Bulk Delete"}
                        </span>
                      </div>
                      <p className="text-[11.5px] text-[#6b7280]">
                        ID: <code className="font-mono">{r.channel_id}</code> · Next:{" "}
                        <strong>{formatRelative(r.next_purge_at, true)}</strong> · Last:{" "}
                        {formatRelative(r.last_purged_at, false)}
                      </p>
                      {r.last_error && (
                        <p className="text-[11px] font-medium text-red-500">Error: {r.last_error}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={runningId === r.id}
                        onClick={() => runNow(r)}
                        className={`${btn} inline-flex items-center gap-1 px-3 py-1.5 text-xs`}
                      >
                        <Zap className={`h-3.5 w-3.5 ${runningId === r.id ? "animate-pulse" : ""}`} />
                        {runningId === r.id ? "Purging…" : "Purge Now"}
                      </button>
                      <button type="button" onClick={() => toggleRule(r)} className={`${ghost} px-2.5 py-1.5 text-xs`}>
                        {r.enabled ? "Pause" : "Resume"}
                      </button>
                      <button type="button" onClick={() => startEdit(r)} className={`${ghost} px-2.5 py-1.5 text-xs`}>
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteRule(r)}
                        className="rounded-[10px] border border-red-200 bg-red-50 p-1.5 text-red-600 hover:bg-red-100"
                        title="Delete rule"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: LIVE DISCORD EMBED PREVIEW */}
        <div className="space-y-4 xl:col-span-5">
          <div className="rounded-2xl border border-white/10 bg-[#1e1f22] p-5 text-[#dbdee1] shadow-xl xl:sticky xl:top-6">
            <div className="mb-3 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <span>Live Discord Preview</span>
              <span className="text-[11px] font-normal text-zinc-500">{intervalLabel(intervalMinutes)}</span>
            </div>

            <div className="rounded-xl bg-[#313338] p-4">
              <div className="flex items-start gap-3">
                <img
                  src={FIXED_AVATAR_URL}
                  alt="Kami Games Keys"
                  className="h-10 w-10 shrink-0 rounded-full object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <span className="text-sm font-semibold" style={{ color: accentColor }}>
                      Kami Games Keys
                    </span>
                    <span className="rounded bg-[#5865F2] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      ✓ APP
                    </span>
                    <span className="text-[11px] text-zinc-400">Today</span>
                  </div>

                  <div
                    className="flex items-start justify-between gap-3 rounded-md bg-[#2b2d31] p-3.5"
                    style={{ borderLeft: `4px solid ${accentColor}` }}
                  >
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="text-[15px] font-bold text-white">{title || "Automatic Purge"}</p>
                      <p className="text-[13px] leading-relaxed text-[#dbdee1]">
                        {description ||
                          "Kami Games Keys cleans chatting channels every hour to maintain a clean environment."}
                      </p>
                      <div className="pt-1 text-[13px]">
                        <p className="font-bold text-white">Nuke Information</p>
                        <p className="mt-0.5">
                          ▸ <strong>Next Nuke:</strong>{" "}
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-zinc-100">
                            {previewNextLabel}
                          </span>
                        </p>
                        <p className="mt-1">
                          ▸ <strong>Last Nuked:</strong>{" "}
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-zinc-100">just now</span>
                        </p>
                      </div>
                    </div>

                    <img
                      src={thumbnailUrl.trim() || FIXED_AVATAR_URL}
                      alt=""
                      className="h-16 w-16 shrink-0 rounded-lg border border-white/10 bg-black object-cover"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-white/10 bg-[#2b2d31] p-3 text-xs leading-relaxed text-zinc-300">
              <strong className="text-white">Bot Permissions Needed:</strong>
              <br />• <strong>Clone &amp; Nuke</strong>: Bot role needs <code>Manage Channels</code> (updates Channel ID
              automatically after each nuke).
              <br />• <strong>Bulk Delete</strong>: Bot role needs <code>Manage Messages</code> &amp;{" "}
              <code>Read Message History</code>.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
