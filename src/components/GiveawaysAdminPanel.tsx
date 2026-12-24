"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Dices,
  Gift,
  RefreshCw,
  RotateCcw,
  Trash2,
  Trophy,
  Upload,
  Users,
} from "lucide-react";

type Props = {
  api: (path: string, body?: unknown) => Promise<any>;
  uploadImage: (file: File) => Promise<string>;
  inp: string;
  card: string;
  ghost: string;
};

type WinnerRow = {
  id: string;
  display_name: string;
  discord_id: string | null;
  contact_telegram?: string | null;
  contact_discord?: string | null;
  won_key_code: string | null;
  dm_delivered: boolean;
  rerolled: boolean;
};

type GiveawayItem = {
  id: string;
  title: string;
  description: string;
  prize_type: "product" | "custom";
  product_id: string | null;
  product_name: string | null;
  custom_prize: string | null;
  winner_count: number;
  target_mode: "both" | "discord" | "website";
  accent_color: string;
  banner_url: string | null;
  require_discord_member: boolean;
  required_role_id: string | null;
  bonus_role_id: string | null;
  bonus_multiplier: number;
  min_redeems: number;
  auto_deliver_keys: boolean;
  status: "active" | "ended" | "cancelled";
  ends_at: string;
  ended_at: string | null;
  entry_count: number;
  winners: WinnerRow[];
  created_at: string;
};

type EntryItem = {
  id: string;
  display_name: string;
  contact_telegram?: string | null;
  contact_discord?: string | null;
  source: "website" | "discord";
  weight: number;
  created_at: string;
};

const DURATION_PRESETS = [
  { label: "15 Mins (Flash)", minutes: 15 },
  { label: "1 Hour", minutes: 60 },
  { label: "6 Hours", minutes: 360 },
  { label: "24 Hours", minutes: 1440 },
  { label: "3 Days", minutes: 4320 },
  { label: "7 Days", minutes: 10080 },
];

export default function GiveawaysAdminPanel({ api, uploadImage, inp, card, ghost }: Props) {
  const [giveaways, setGiveaways] = useState<GiveawayItem[]>([]);
  const [products, setProducts] = useState<Array<{ id: string; name: string }>>([]);
  const [webhookPresets, setWebhookPresets] = useState<Array<{ id: string; label: string; webhook_masked: string }>>([]);
  const [guildChannels, setGuildChannels] = useState<Array<{ id: string; name: string }>>([]);
  const [guildRoles, setGuildRoles] = useState<Array<{ id: string; name: string }>>([]);

  // Builder state
  const [title, setTitle] = useState("Netflix Premium Mega Giveaway");
  const [description, setDescription] = useState("");
  const [prizeType, setPrizeType] = useState<"product" | "custom">("product");
  const [productId, setProductId] = useState("");
  const [customPrize, setCustomPrize] = useState("");
  const [winnerCount, setWinnerCount] = useState(1);
  const [durationMinutes, setDurationMinutes] = useState(1440);
  const [targetMode, setTargetMode] = useState<"both" | "discord" | "website">("both");
  const [accentColor, setAccentColor] = useState("#38e58c");
  const [bannerUrl, setBannerUrl] = useState("");

  // Discord delivery
  const [presetId, setPresetId] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [discordChannelId, setDiscordChannelId] = useState("");

  // Eligibility & delivery options
  const [requireDiscordMember, setRequireDiscordMember] = useState(false);
  const [requiredRoleId, setRequiredRoleId] = useState("");
  const [bonusRoleId, setBonusRoleId] = useState("");
  const [bonusMultiplier, setBonusMultiplier] = useState(2);
  const [minRedeems, setMinRedeems] = useState(0);
  const [autoDeliverKeys, setAutoDeliverKeys] = useState(true);

  // Entrants modal/drawer
  const [entriesForId, setEntriesForId] = useState<string | null>(null);
  const [entriesList, setEntriesList] = useState<EntryItem[]>([]);

  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const okFlash = (text: string) => {
    setErr("");
    setMsg(text);
  };
  const errFlash = (e: unknown) => {
    setMsg("");
    setErr((e as Error)?.message || "Action failed");
  };

  const loadAll = useCallback(async () => {
    try {
      const [d, gInfo] = await Promise.all([
        api("giveaways"),
        api("discord-tickets/guild-info", {}).catch(() => null),
      ]);
      const prods = d.products ?? [];
      setGiveaways(d.giveaways ?? []);
      setProducts(prods);
      setWebhookPresets(d.webhookPresets ?? []);
      if (prods.length > 0 && !productId) setProductId(prods[0].id);
      if (gInfo?.textChannels) setGuildChannels(gInfo.textChannels);
      if (gInfo?.roles) setGuildRoles(gInfo.roles);
    } catch (e) {
      errFlash(e);
    }
  }, [api, productId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function launchGiveaway() {
    setBusy(true);
    try {
      if (targetMode !== "website" && !presetId && !webhookUrl.trim() && !discordChannelId.trim()) {
        throw new Error("Pick a Discord Webhook preset, paste a Webhook URL, or select Website Only.");
      }
      await api("giveaways/create", {
        title,
        description,
        prize_type: prizeType,
        product_id: prizeType === "product" ? productId || null : null,
        custom_prize: prizeType === "custom" ? customPrize : null,
        winner_count: winnerCount,
        duration_minutes: durationMinutes,
        target_mode: targetMode,
        accent_color: accentColor,
        banner_url: bannerUrl || null,
        require_discord_member: requireDiscordMember,
        required_role_id: requiredRoleId || null,
        bonus_role_id: bonusRoleId || null,
        bonus_multiplier: bonusMultiplier,
        min_redeems: minRedeems,
        auto_deliver_keys: autoDeliverKeys,
        presetId: presetId || null,
        webhookUrl: presetId ? null : webhookUrl.trim() || null,
        discord_channel_id: discordChannelId || null,
      });
      await loadAll();
      okFlash(`Launched giveaway "${title}"!`);
    } catch (e) {
      errFlash(e);
    } finally {
      setBusy(false);
    }
  }

  async function viewEntries(id: string) {
    if (entriesForId === id) {
      setEntriesForId(null);
      return;
    }
    try {
      const d = await api(`giveaways/entries?id=${encodeURIComponent(id)}`);
      setEntriesList(d.entries ?? []);
      setEntriesForId(id);
    } catch (e) {
      errFlash(e);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-semibold text-white">
            <Gift className="h-6 w-6 text-emerald-400" />
            Giveaways Manager
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Launch Website + Discord giveaways with automatic real KG Redeem Key generation, Booster multipliers &amp; winner DM delivery.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          className="inline-flex h-[40px] items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-white hover:bg-white/10"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {msg && (
        <p className="rounded-[12px] border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          {msg}
        </p>
      )}
      {err && <p className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{err}</p>}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* LEFT: CREATE GIVEAWAY */}
        <div className={`${card} space-y-4 xl:col-span-6`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#151717]">Create New Giveaway</h2>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              Auto Key Delivery
            </span>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Giveaway Title</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={`${inp} w-full`} />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Prize Type</span>
              <select
                value={prizeType}
                onChange={(e) => setPrizeType(e.target.value as "product" | "custom")}
                className={`${inp} w-full`}
              >
                <option value="product">🎁 Real KG Product Key (Auto-Generated)</option>
                <option value="custom">🎟️ Custom Prize Text</option>
              </select>
            </label>

            {prizeType === "product" ? (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Store Product</span>
                <select value={productId} onChange={(e) => setProductId(e.target.value)} className={`${inp} w-full`}>
                  <option value="">Choose product…</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Custom Prize Name</span>
                <input
                  value={customPrize}
                  onChange={(e) => setCustomPrize(e.target.value)}
                  placeholder="e.g. Discord Nitro / $25 Gift Card"
                  className={`${inp} w-full`}
                />
              </label>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Winners (1–25)</span>
              <input
                type="number"
                min={1}
                max={25}
                value={winnerCount}
                onChange={(e) => setWinnerCount(Math.max(1, Math.min(25, Number(e.target.value) || 1)))}
                className={`${inp} w-full`}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Duration</span>
              <select
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className={`${inp} w-full`}
              >
                {DURATION_PRESETS.map((d) => (
                  <option key={d.minutes} value={d.minutes}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Where to Run</span>
              <select
                value={targetMode}
                onChange={(e) => setTargetMode(e.target.value as "both" | "discord" | "website")}
                className={`${inp} w-full`}
              >
                <option value="both">Website + Discord</option>
                <option value="discord">Discord Only</option>
                <option value="website">Website Only</option>
              </select>
            </label>
          </div>

          {targetMode !== "website" && (
            <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
              <span className="block text-xs font-semibold text-indigo-950">
                Discord Delivery (Webhook URL or Bot Channel)
              </span>
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  value={presetId}
                  onChange={(e) => setPresetId(e.target.value)}
                  className={`${inp} bg-white text-xs`}
                >
                  <option value="">Paste Webhook URL or pick Channel…</option>
                  {webhookPresets.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      Webhook: {pr.label}
                    </option>
                  ))}
                </select>
                {guildChannels.length > 0 && (
                  <select
                    value={discordChannelId}
                    onChange={(e) => setDiscordChannelId(e.target.value)}
                    className={`${inp} bg-white text-xs`}
                  >
                    <option value="">Or pick Server Channel…</option>
                    {guildChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {!presetId && !discordChannelId && (
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                  className={`${inp} w-full bg-white font-mono text-xs`}
                />
              )}
            </div>
          )}

          {/* Visuals */}
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Embed Color</span>
              <div className="flex h-[42px] items-center gap-2 rounded-[10px] border-[1.5px] border-[#ecedec] px-2.5">
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="h-7 w-9 cursor-pointer border-0 bg-transparent p-0"
                />
                <span className="font-mono text-xs text-[#6b7280]">{accentColor.toUpperCase()}</span>
              </div>
            </label>

            <div className="space-y-1 sm:col-span-2">
              <span className="block text-xs font-semibold text-[#6b7280]">Optional Banner Image</span>
              <div className="flex gap-1.5">
                <input
                  value={bannerUrl}
                  onChange={(e) => setBannerUrl(e.target.value)}
                  placeholder="Any image URL or Upload"
                  className={`${inp} min-w-0 flex-1 text-xs`}
                />
                <label className={`${ghost} inline-flex cursor-pointer items-center gap-1 text-xs`}>
                  <Upload className="h-3.5 w-3.5" />
                  {uploading ? "…" : "Upload"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setUploading(true);
                      try {
                        const url = await uploadImage(f);
                        setBannerUrl(url);
                        okFlash("Uploaded giveaway banner.");
                      } catch (ex) {
                        errFlash(ex);
                      } finally {
                        setUploading(false);
                      }
                    }}
                  />
                </label>
              </div>
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Description (Optional)</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Any rules or details..."
              className="w-full rounded-[10px] border-[1.5px] border-[#ecedec] p-2.5 text-xs outline-none focus:border-[#2d79f3]"
            />
          </label>

          {/* Requirements & Bonus Entries */}
          <div className="space-y-2.5 rounded-xl border border-[#ecedec] bg-[#fafafa] p-3.5 text-xs">
            <span className="block font-semibold text-[#151717]">Entry Rules &amp; Perks</span>
            <label className="flex cursor-pointer items-center justify-between">
              <span>Require Discord Server Membership</span>
              <input
                type="checkbox"
                checked={requireDiscordMember}
                onChange={(e) => setRequireDiscordMember(e.target.checked)}
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between">
              <span>Auto-Generate Keys &amp; DM Winners When Ended</span>
              <input
                type="checkbox"
                checked={autoDeliverKeys}
                onChange={(e) => setAutoDeliverKeys(e.target.checked)}
              />
            </label>

            <div className="grid gap-2 pt-1 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-[#6b7280]">Min Redeemed Keys</span>
                <input
                  type="number"
                  min={0}
                  value={minRedeems}
                  onChange={(e) => setMinRedeems(Math.max(0, Number(e.target.value) || 0))}
                  className={`${inp} w-full text-xs`}
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-[#6b7280]">Required Role (Opt)</span>
                {guildRoles.length > 0 ? (
                  <select value={requiredRoleId} onChange={(e) => setRequiredRoleId(e.target.value)} className={`${inp} w-full text-xs`}>
                    <option value="">None</option>
                    {guildRoles.map((r) => (
                      <option key={r.id} value={r.id}>
                        @{r.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={requiredRoleId}
                    onChange={(e) => setRequiredRoleId(e.target.value)}
                    placeholder="Role ID"
                    className={`${inp} w-full font-mono text-xs`}
                  />
                )}
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-[#6b7280]">Bonus Role ({bonusMultiplier}×)</span>
                {guildRoles.length > 0 ? (
                  <select value={bonusRoleId} onChange={(e) => setBonusRoleId(e.target.value)} className={`${inp} w-full text-xs`}>
                    <option value="">None</option>
                    {guildRoles.map((r) => (
                      <option key={r.id} value={r.id}>
                        @{r.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={bonusRoleId}
                    onChange={(e) => setBonusRoleId(e.target.value)}
                    placeholder="Booster Role ID"
                    className={`${inp} w-full font-mono text-xs`}
                  />
                )}
              </label>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={launchGiveaway}
            className="flex h-[44px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#151717] text-sm font-semibold text-white transition hover:bg-black disabled:opacity-60"
          >
            <Gift className="h-4 w-4 text-emerald-400" />
            {busy ? "Launching…" : "Launch Giveaway"}
          </button>
        </div>

        {/* RIGHT: LIVE & PAST GIVEAWAYS */}
        <div className="space-y-4 xl:col-span-6">
          <div className={`${card} space-y-3`}>
            <h2 className="text-sm font-semibold text-[#151717]">Active &amp; Recent Giveaways ({giveaways.length})</h2>

            {giveaways.length === 0 ? (
              <p className="rounded-xl bg-[#fafafa] p-6 text-center text-xs text-[#6b7280]">
                No giveaways yet. Create your first giveaway on the left!
              </p>
            ) : (
              <div className="space-y-3">
                {giveaways.map((gw) => {
                  const activeWinners = (gw.winners ?? []).filter((w) => !w.rerolled);
                  return (
                    <div key={gw.id} className="space-y-2.5 rounded-xl border border-[#ecedec] bg-[#fafafa] p-3.5 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="text-sm text-[#151717]">{gw.title}</strong>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase ${
                                gw.status === "active"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : gw.status === "ended"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-zinc-200 text-zinc-700"
                              }`}
                            >
                              {gw.status}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[#6b7280]">
                            Prize:{" "}
                            <strong className="text-[#151717]">
                              {gw.winner_count}× {gw.prize_type === "product" ? gw.product_name || "Product Key" : gw.custom_prize}
                            </strong>{" "}
                            · {gw.entry_count} entries ·{" "}
                            {gw.status === "active"
                              ? `Ends ${new Date(gw.ends_at).toLocaleString()}`
                              : `Ended ${new Date(gw.ended_at || gw.ends_at).toLocaleString()}`}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button type="button" onClick={() => viewEntries(gw.id)} className={ghost}>
                            <Users className="mr-1 inline h-3.5 w-3.5" /> Entries ({gw.entry_count})
                          </button>
                          {gw.status === "active" && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await api("giveaways/end", { id: gw.id });
                                    await loadAll();
                                    okFlash(`Ended "${gw.title}" & picked winners!`);
                                  } catch (e) {
                                    errFlash(e);
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-700"
                              >
                                <Dices className="h-3.5 w-3.5" /> End Now
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  if (!confirm("Cancel this giveaway?")) return;
                                  await api("giveaways/cancel", { id: gw.id });
                                  await loadAll();
                                }}
                                className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 font-semibold text-red-600"
                              >
                                Cancel
                              </button>
                            </>
                          )}
                          {gw.status !== "active" && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (!confirm("Delete this giveaway record?")) return;
                                await api("giveaways/delete", { id: gw.id });
                                await loadAll();
                              }}
                              className="rounded-lg p-1.5 text-red-500 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Entrants Drawer */}
                      {entriesForId === gw.id && (
                        <div className="max-h-48 overflow-y-auto rounded-lg border border-[#ecedec] bg-white p-2.5">
                          <p className="mb-1.5 font-semibold text-[#151717]">Entrants ({entriesList.length})</p>
                          {entriesList.length === 0 ? (
                            <p className="text-[#6b7280]">No entries yet.</p>
                          ) : (
                            entriesList.map((e) => (
                              <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f3f3f4] py-1.5">
                                <span className="flex flex-wrap items-center gap-1.5">
                                  <strong>{e.display_name}</strong>
                                  <span className="text-[#6b7280]">({e.source} · {e.weight}×)</span>
                                  {e.contact_telegram && (
                                    <a
                                      href={`https://t.me/${e.contact_telegram.replace(/^@/, "")}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700 hover:underline"
                                    >
                                      TG: {e.contact_telegram}
                                    </a>
                                  )}
                                  {e.contact_discord && (
                                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
                                      DC: {e.contact_discord}
                                    </span>
                                  )}
                                </span>
                                {gw.status === "active" && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await api("giveaways/entries/remove", { giveawayId: gw.id, entryId: e.id });
                                      viewEntries(gw.id);
                                      loadAll();
                                    }}
                                    className="text-red-600 hover:underline"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      )}

                      {/* Winners List */}
                      {activeWinners.length > 0 && (
                        <div className="space-y-1.5 rounded-lg border border-emerald-200 bg-white p-2.5">
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1 font-semibold text-emerald-800">
                              <Trophy className="h-3.5 w-3.5" /> Winners ({activeWinners.length})
                            </span>
                          </div>
                          {activeWinners.map((w) => (
                            <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f3f3f4] pt-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-[#151717]">{w.display_name}</span>
                                {w.contact_telegram && (
                                  <a
                                    href={`https://t.me/${w.contact_telegram.replace(/^@/, "")}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700 hover:underline"
                                  >
                                    TG: {w.contact_telegram}
                                  </a>
                                )}
                                {w.contact_discord && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(w.contact_discord!);
                                      okFlash(`Copied Discord contact: ${w.contact_discord}`);
                                    }}
                                    className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700"
                                  >
                                    DC: {w.contact_discord} <Copy className="h-2.5 w-2.5" />
                                  </button>
                                )}
                                {w.won_key_code && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(w.won_key_code!);
                                      okFlash(`Copied ${w.won_key_code}`);
                                    }}
                                    className="inline-flex items-center gap-1 rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px]"
                                  >
                                    {w.won_key_code} <Copy className="h-3 w-3" />
                                  </button>
                                )}
                                {w.dm_delivered && (
                                  <span className="text-[11px] text-emerald-700">
                                    <CheckCircle2 className="mr-0.5 inline h-3 w-3" /> DM Sent
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await api("giveaways/reroll", { giveawayId: gw.id, winnerId: w.id });
                                    await loadAll();
                                    okFlash(`Rerolled winner cleanly!`);
                                  } catch (ex) {
                                    errFlash(ex);
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded border border-[#ecedec] px-2 py-0.5 text-[11px] font-medium hover:bg-zinc-50"
                              >
                                <RotateCcw className="h-3 w-3" /> Reroll
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
