"use client";

import { useCallback, useEffect, useState } from "react";
import { Megaphone, Plus, Send, Trash2, Upload, RotateCcw } from "lucide-react";

type Props = {
  api: (path: string, body?: unknown) => Promise<any>;
  uploadImage: (file: File) => Promise<string>;
  inp: string;
  card: string;
  btn: string;
  ghost: string;
};

type Preset = {
  id: string;
  label: string;
  webhook_masked: string;
  created_at: string;
};

type PostLog = {
  id: string;
  channel_label: string | null;
  title: string;
  color: string;
  sender_name: string;
  description: string;
  thumbnail_url: string | null;
  banner_url: string | null;
  buttons: PosterButton[];
  created_at: string;
};

type PosterButton = {
  emoji: string;
  label: string;
  url: string;
};

const FIXED_AVATAR_URL = "/images/kg-discord-avatar.jpg";

const SAMPLE_DESCRIPTION = `- Lifetime Warranty
- Guaranteed Subscription
- Keys Available in STOCK
- Works on every device PC/Phone

### Price
- Lifetime key - $19.99

### Payments we accept
- Credit/Debit Card
- Rewarble visa gift card
- Crypto: BTC, LTC, ETH, SOL, USDT, USDC`;

const DEFAULT_BUTTONS: PosterButton[] = [
  { emoji: "🎟️", label: "Open a ticket", url: "https://discord.com/channels/1384473347701604402" },
  { emoji: "🛒", label: "Purchase", url: "https://kg-redeem.vercel.app" },
];

function previewImageUrl(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  if (s.startsWith("/")) return s;
  const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withProto);
    if (u.hostname === "drive.google.com") {
      const m = u.pathname.match(/\/file\/d\/([^/]+)/);
      const id = m?.[1] || u.searchParams.get("id");
      if (id) return `https://drive.google.com/uc?export=view&id=${encodeURIComponent(id)}`;
    }
    if (u.hostname.endsWith("dropbox.com")) {
      u.searchParams.delete("dl");
      u.searchParams.set("raw", "1");
      return u.toString();
    }
    return u.toString();
  } catch {
    return "";
  }
}

function renderDiscordLines(text: string) {
  return text.split("\n").map((line, i) => {
    if (line.startsWith("### ")) {
      return (
        <h4 key={i} className="pt-2 text-[14px] font-bold text-white">
          {line.slice(4)}
        </h4>
      );
    }
    if (line.startsWith("## ")) {
      return (
        <h3 key={i} className="pt-2 text-[15px] font-bold text-white">
          {line.slice(3)}
        </h3>
      );
    }
    if (line.startsWith("- ") || line.startsWith("• ")) {
      return (
        <div key={i} className="flex items-start gap-2 pl-1">
          <span className="text-[#949ba4]">•</span>
          <span>{line.slice(2)}</span>
        </div>
      );
    }
    if (!line.trim()) return <div key={i} className="h-1" />;
    return <p key={i}>{line}</p>;
  });
}

export default function DiscordPosterPanel({ api, uploadImage, inp, card, btn, ghost }: Props) {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [posts, setPosts] = useState<PostLog[]>([]);
  const [products, setProducts] = useState<any[]>([]);

  // Webhook targeting + Bot interactive mode
  const [sendMode, setSendMode] = useState<"webhook" | "bot">("webhook");
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [channelLabel, setChannelLabel] = useState("");
  const [botChannelId, setBotChannelId] = useState("");
  const [botChannels, setBotChannels] = useState<Array<{ id: string; name: string }>>([]);
  const [ticketPanels, setTicketPanels] = useState<Array<{ id: string; name: string; panel_type: string }>>([]);
  const [interactiveTicketPanelId, setInteractiveTicketPanelId] = useState("");

  // Embed form state
  const [senderName, setSenderName] = useState("Kami Games Keys");
  const [title, setTitle] = useState("SPOTIFY LIFETIME");
  const [color, setColor] = useState("#e50914");
  const [description, setDescription] = useState(SAMPLE_DESCRIPTION);
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [buttons, setButtons] = useState<PosterButton[]>(DEFAULT_BUTTONS);

  const [busy, setBusy] = useState(false);
  const [uploadingField, setUploadingField] = useState<"thumb" | "banner" | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [posterData, prodData, tktData] = await Promise.all([
        api("discord-poster"),
        api("products"),
        api("discord-tickets").catch(() => ({ panels: [] })),
      ]);
      setPresets(posterData.presets ?? []);
      setPosts(posterData.posts ?? []);
      setProducts(prodData.products ?? []);
      const pList = (tktData?.panels ?? []) as Array<{ id: string; name: string; panel_type: string }>;
      setTicketPanels(pList);
      if (pList.length > 0) {
        const purchasePanel = pList.find((p) => p.panel_type === "purchase") || pList[0];
        setInteractiveTicketPanelId((prev) => prev || purchasePanel.id);
      }
      if (tktData?.config?.has_bot_token) {
        const gInfo = await api("discord-tickets/guild-info", {}).catch(() => null);
        if (gInfo?.textChannels) setBotChannels(gInfo.textChannels);
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [api]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function okFlash(text: string) {
    setErr("");
    setMsg(text);
  }

  function errFlash(e: unknown) {
    setMsg("");
    setErr((e as Error)?.message || "Action failed");
  }

  async function savePreset() {
    if (!channelLabel.trim() || !webhookUrl.trim()) {
      errFlash(new Error("Enter both a channel label (e.g. #spotify-keys) and a Discord webhook URL."));
      return;
    }
    setBusy(true);
    try {
      const d = await api("discord-poster/presets", { label: channelLabel, webhookUrl });
      setChannelLabel("");
      setWebhookUrl("");
      if (d.preset?.id) setSelectedPresetId(d.preset.id);
      await loadAll();
      okFlash(`Saved webhook preset "${d.preset?.label ?? "Channel"}".`);
    } catch (e) {
      errFlash(e);
    } finally {
      setBusy(false);
    }
  }

  async function deletePreset(id: string) {
    setBusy(true);
    try {
      await api("discord-poster/presets/delete", { id });
      if (selectedPresetId === id) setSelectedPresetId("");
      await loadAll();
      okFlash("Removed saved webhook.");
    } catch (e) {
      errFlash(e);
    } finally {
      setBusy(false);
    }
  }

  function applyProduct(productId: string) {
    const p = products.find((x) => x.id === productId);
    if (!p) return;
    setTitle(p.name.toUpperCase());
    if (p.logo_url) setThumbnailUrl(p.logo_url);
    const priceLine =
      p.price_cents != null
        ? `\n\n### Price\n- ${p.name} key - $${(p.price_cents / 100).toFixed(2)}`
        : "";
    setDescription(
      `- ${p.description || "Authorized instant digital key delivery"}\n- Keys Available in STOCK\n- Self-Service Replacements Included${priceLine}\n\n### Payments we accept\n- Credit/Debit Card\n- Rewarble visa gift card\n- Crypto: BTC, LTC, ETH, SOL, USDT, USDC`
    );
    if (p.purchase_url) {
      setButtons((prev) => {
        const next = [...prev];
        const buyIdx = next.findIndex((b) => b.label.toLowerCase().includes("purchase") || b.label.toLowerCase().includes("buy"));
        if (buyIdx >= 0) {
          next[buyIdx] = { ...next[buyIdx], url: p.purchase_url };
        } else {
          next.push({ emoji: "🛒", label: "Purchase", url: p.purchase_url });
        }
        return next;
      });
    }
  }

  async function handleFileUpload(file: File, target: "thumb" | "banner") {
    setUploadingField(target);
    try {
      const url = await uploadImage(file);
      if (target === "thumb") setThumbnailUrl(url);
      else setBannerUrl(url);
      okFlash(target === "thumb" ? "Thumbnail uploaded." : "Banner image uploaded.");
    } catch (e) {
      errFlash(e);
    } finally {
      setUploadingField(null);
    }
  }

  async function sendToDiscord() {
    setBusy(true);
    setMsg("");
    setErr("");
    try {
      await api("discord-poster/send", {
        sendMode,
        presetId: sendMode === "webhook" ? selectedPresetId || null : null,
        webhookUrl: sendMode === "webhook" && !selectedPresetId ? webhookUrl : null,
        botChannelId: sendMode === "bot" ? botChannelId || null : null,
        interactiveTicketPanelId: sendMode === "bot" && interactiveTicketPanelId ? interactiveTicketPanelId : null,
        senderName,
        title,
        color,
        description,
        thumbnailUrl: thumbnailUrl || null,
        bannerUrl: bannerUrl || null,
        buttons,
      });
      await loadAll();
      okFlash(
        sendMode === "bot" && interactiveTicketPanelId
          ? "Posted product card via Ticket Bot with interactive Open Ticket button!"
          : "Posted product showcase message to Discord with link buttons!"
      );
    } catch (e) {
      errFlash(e);
    } finally {
      setBusy(false);
    }
  }

  function loadPost(post: PostLog) {
    setSenderName(post.sender_name || "Kami Games Keys");
    setTitle(post.title);
    setColor(post.color || "#e50914");
    setDescription(post.description);
    setThumbnailUrl(post.thumbnail_url ?? "");
    setBannerUrl(post.banner_url ?? "");
    setButtons(Array.isArray(post.buttons) ? post.buttons : DEFAULT_BUTTONS);
    okFlash(`Loaded "${post.title}" into editor.`);
  }

  const pvThumb = previewImageUrl(thumbnailUrl);
  const pvBanner = previewImageUrl(bannerUrl);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-semibold text-white">
            <Megaphone className="h-6 w-6 text-[#5865F2]" />
            Discord Product Poster
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Publish formatted product embeds with thumbnails, banners, and link buttons directly to Discord channels.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTitle("SPOTIFY LIFETIME");
              setColor("#e50914");
              setDescription(SAMPLE_DESCRIPTION);
              setButtons(DEFAULT_BUTTONS);
              okFlash("Reset to sample layout.");
            }}
            className="inline-flex h-[42px] items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/5 px-3.5 text-xs font-medium text-white transition hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Sample
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={sendToDiscord}
            className="inline-flex h-[42px] items-center gap-2 rounded-[10px] bg-[#5865F2] px-5 text-sm font-semibold text-white shadow transition hover:bg-[#4752C4] disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {busy ? "Posting…" : "Send to Discord"}
          </button>
        </div>
      </div>

      {msg && (
        <p className="rounded-[12px] border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          {msg}
        </p>
      )}
      {err && (
        <p className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{err}</p>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* LEFT COLUMN: Builder Form */}
        <div className={`${card} space-y-5 xl:col-span-7`}>
          {/* Delivery Mode + Channel Selector + Product Preset */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#ecedec] bg-[#fafafa] p-2">
            <button
              type="button"
              onClick={() => setSendMode("webhook")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                sendMode === "webhook" ? "bg-[#151717] text-white" : "text-[#6b7280] hover:text-[#151717]"
              }`}
            >
              Send via Webhook (Fixed KG Avatar + Link Buttons)
            </button>
            <button
              type="button"
              onClick={() => setSendMode("bot")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                sendMode === "bot" ? "bg-[#5865F2] text-white" : "text-[#6b7280] hover:text-[#151717]"
              }`}
            >
              🎫 Send via Ticket Bot (Interactive Purchase Ticket Button)
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {sendMode === "webhook" ? (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#151717]">Target Discord Channel Webhook</span>
                <div className="flex gap-1.5">
                  <select
                    value={selectedPresetId}
                    onChange={(e) => setSelectedPresetId(e.target.value)}
                    className={`${inp} min-w-0 flex-1`}
                  >
                    <option value="">Paste custom webhook URL below</option>
                    {presets.map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.label} ({pr.webhook_masked.slice(-14)})
                      </option>
                    ))}
                  </select>
                  {selectedPresetId && (
                    <button
                      type="button"
                      onClick={() => deletePreset(selectedPresetId)}
                      title="Delete saved webhook"
                      className="rounded-[10px] border border-red-200 bg-red-50 px-2.5 text-red-600 hover:bg-red-100"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </label>
            ) : (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#151717]">Target Discord Channel (via Bot)</span>
                {botChannels.length > 0 ? (
                  <select
                    value={botChannelId}
                    onChange={(e) => setBotChannelId(e.target.value)}
                    className={`${inp} w-full`}
                  >
                    <option value="">Select Discord channel…</option>
                    {botChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={botChannelId}
                    onChange={(e) => setBotChannelId(e.target.value)}
                    placeholder="Channel ID (configure Bot Token in Discord Tickets)"
                    className={`${inp} w-full font-mono text-xs`}
                  />
                )}
              </label>
            )}

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#151717]">Auto-Fill From Product</span>
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) applyProduct(e.target.value);
                }}
                className={`${inp} w-full`}
              >
                <option value="">Choose a KG Keys product…</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {sendMode === "bot" && (
            <label className="block rounded-xl border border-indigo-200 bg-indigo-50 p-3">
              <span className="mb-1 block text-xs font-semibold text-indigo-950">
                🎫 Interactive Open Ticket Button (Opens Modal on Click!)
              </span>
              <select
                value={interactiveTicketPanelId}
                onChange={(e) => setInteractiveTicketPanelId(e.target.value)}
                className={`${inp} w-full bg-white text-xs`}
              >
                <option value="">None (only use link buttons below)</option>
                {ticketPanels.map((tp) => (
                  <option key={tp.id} value={tp.id}>
                    {tp.panel_type === "purchase" ? "🛒 " : "🎟️ "}
                    {tp.name} (Opens modal & creates private channel)
                  </option>
                ))}
              </select>
            </label>
          )}

          {sendMode === "webhook" && !selectedPresetId && (
            <div className="grid gap-3 rounded-xl border border-[#ecedec] bg-[#fafafa] p-3.5 sm:grid-cols-3">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">
                  Discord Webhook URL (buttons auto-enabled via ?with_components=true)
                </span>
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                  className={`${inp} w-full font-mono text-xs`}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Save Channel As</span>
                <div className="flex gap-1.5">
                  <input
                    value={channelLabel}
                    onChange={(e) => setChannelLabel(e.target.value)}
                    placeholder="#spotify-keys"
                    className={`${inp} min-w-0 flex-1`}
                  />
                  <button type="button" disabled={busy} onClick={savePreset} className={ghost}>
                    Save
                  </button>
                </div>
              </label>
            </div>
          )}

          {/* Sender Identity (Fixed KG Logo Avatar) & Embed Title / Color */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex items-center gap-2.5 rounded-[10px] border-[1.5px] border-[#ecedec] bg-[#fafafa] px-3 py-2">
              <img
                src={FIXED_AVATAR_URL}
                alt="KG Avatar"
                className="h-9 w-9 shrink-0 rounded-full border border-black/15 object-cover"
              />
              <div className="min-w-0 flex-1">
                <span className="block text-[10px] font-semibold uppercase text-[#6b7280]">Fixed KG Avatar</span>
                <input
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="Sender Name"
                  className="w-full border-0 bg-transparent text-sm font-semibold text-[#151717] outline-none"
                />
              </div>
            </div>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Card Title</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="SPOTIFY LIFETIME"
                className={`${inp} w-full font-semibold`}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Accent Side Color</span>
              <div className="flex h-[42px] items-center gap-2 rounded-[10px] border-[1.5px] border-[#ecedec] px-2.5">
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-7 w-9 cursor-pointer border-0 bg-transparent p-0"
                />
                <span className="font-mono text-xs text-[#6b7280]">{color.toUpperCase()}</span>
              </div>
            </label>
          </div>

          {/* Description Markdown */}
          <label className="block">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#6b7280]">
                Card Description (supports `- bullet`, `### Heading`, `**bold**`)
              </span>
              <button
                type="button"
                onClick={() =>
                  setDescription(
                    (d) =>
                      `${d.trim()}\n\n### Payments we accept\n- Credit/Debit Card\n- Rewarble visa gift card\n- Crypto: BTC, LTC, ETH, SOL, USDT, USDC`
                  )
                }
                className="text-[11px] font-semibold text-[#2d79f3] hover:underline"
              >
                + Insert Payments Block
              </button>
            </div>
            <textarea
              rows={9}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-[10px] border-[1.5px] border-[#ecedec] bg-white p-3 font-mono text-xs leading-relaxed outline-none focus:border-[#2d79f3]"
            />
          </label>

          {/* Thumbnail & Banner Image URLs + Upload (Supports all links!) */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#6b7280]">Top-Right Thumbnail Image</span>
              <div className="flex gap-1.5">
                <input
                  value={thumbnailUrl}
                  onChange={(e) => setThumbnailUrl(e.target.value)}
                  placeholder="Any image link (Discord, Imgur, Drive, URL)"
                  className={`${inp} min-w-0 flex-1 text-xs`}
                />
                <label className={`${ghost} inline-flex cursor-pointer items-center gap-1 whitespace-nowrap text-xs`}>
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingField === "thumb" ? "…" : "Upload"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFileUpload(f, "thumb");
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#6b7280]">Bottom Banner Image URL (All links supported)</span>
              <div className="flex gap-1.5">
                <input
                  value={bannerUrl}
                  onChange={(e) => setBannerUrl(e.target.value)}
                  placeholder="Paste any image/GIF URL, Drive, Dropbox, or Upload"
                  className={`${inp} min-w-0 flex-1 text-xs`}
                />
                <label className={`${ghost} inline-flex cursor-pointer items-center gap-1 whitespace-nowrap text-xs`}>
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingField === "banner" ? "…" : "Upload"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFileUpload(f, "banner");
                    }}
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Link Buttons */}
          <div className="space-y-3 rounded-xl border border-[#ecedec] bg-[#fafafa] p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#151717]">Bottom Link Buttons (up to 5)</span>
              {buttons.length < 5 && (
                <button
                  type="button"
                  onClick={() =>
                    setButtons((prev) => [
                      ...prev,
                      { emoji: "🔗", label: "Redeem Key", url: "https://kg-redeem.vercel.app/signup" },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2d79f3] hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Button
                </button>
              )}
            </div>
            <div className="space-y-2">
              {buttons.map((b, i) => (
                <div key={i} className="grid grid-cols-12 gap-1.5">
                  <input
                    value={b.emoji}
                    onChange={(e) =>
                      setButtons((prev) => prev.map((x, idx) => (idx === i ? { ...x, emoji: e.target.value } : x)))
                    }
                    placeholder="🎟️"
                    className="col-span-2 h-9 rounded-lg border border-[#ecedec] bg-white px-2 text-center text-xs outline-none focus:border-[#2d79f3]"
                  />
                  <input
                    value={b.label}
                    onChange={(e) =>
                      setButtons((prev) => prev.map((x, idx) => (idx === i ? { ...x, label: e.target.value } : x)))
                    }
                    placeholder="Label"
                    className="col-span-4 h-9 rounded-lg border border-[#ecedec] bg-white px-2.5 text-xs outline-none focus:border-[#2d79f3]"
                  />
                  <input
                    value={b.url}
                    onChange={(e) =>
                      setButtons((prev) => prev.map((x, idx) => (idx === i ? { ...x, url: e.target.value } : x)))
                    }
                    placeholder="https://..."
                    className="col-span-5 h-9 rounded-lg border border-[#ecedec] bg-white px-2.5 text-xs outline-none focus:border-[#2d79f3]"
                  />
                  <button
                    type="button"
                    onClick={() => setButtons((prev) => prev.filter((_, idx) => idx !== i))}
                    className="col-span-1 h-9 rounded-lg border border-red-200 bg-red-50 text-xs font-bold text-red-600 hover:bg-red-100"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Live Discord Preview & Recent History */}
        <div className="space-y-4 xl:col-span-5">
          <div className="rounded-[20px] border border-white/10 bg-[#1a1c20] p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between text-xs text-zinc-400">
              <span className="font-semibold text-white">Live Discord Preview</span>
              <span>Fixed KG Avatar</span>
            </div>

            <div className="rounded-xl bg-[#313338] p-4 text-[#dbdee1]">
              <div className="flex items-start gap-3">
                <img
                  src={FIXED_AVATAR_URL}
                  alt="Kami Games"
                  className="h-10 w-10 shrink-0 rounded-full object-cover"
                />

                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[15px] font-semibold text-white">{senderName || "Kami Games Keys"}</span>
                    <span className="rounded bg-[#5865F2] px-1.5 py-[1px] text-[10px] font-bold uppercase text-white">
                      APP
                    </span>
                    <span className="text-xs text-[#949ba4]">Just now</span>
                  </div>

                  <div
                    className="max-w-[440px] rounded bg-[#2b2d31] p-4"
                    style={{ borderLeft: `4px solid ${color}` }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <h3 className="text-[15px] font-bold tracking-wide text-white">{title || "PRODUCT"}</h3>
                        <div className="space-y-1 text-[13px] leading-relaxed text-[#dbdee1]">
                          {renderDiscordLines(description)}
                        </div>
                      </div>
                      {pvThumb && (
                        <img
                          src={pvThumb}
                          alt=""
                          className="h-16 w-16 shrink-0 rounded-xl border border-white/10 bg-[#18191c] object-cover"
                        />
                      )}
                    </div>

                    {pvBanner && (
                      <div className="mt-3 overflow-hidden rounded-lg border border-white/10 bg-black/30">
                        <img src={pvBanner} alt="" className="max-h-40 w-full object-cover" />
                      </div>
                    )}
                  </div>

                  {(buttons.some((b) => b.label.trim() && b.url.trim()) ||
                    (sendMode === "bot" && interactiveTicketPanelId)) && (
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      {sendMode === "bot" && interactiveTicketPanelId && (
                        <span className="inline-flex items-center gap-1.5 rounded-[3px] bg-[#5865F2] px-3.5 py-1.5 text-xs font-medium text-white">
                          <span>🎫</span>
                          <span>Open a ticket</span>
                        </span>
                      )}
                      {buttons
                        .filter((b) => b.label.trim() && b.url.trim())
                        .map((b, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1.5 rounded-[3px] bg-[#4e5058] px-3.5 py-1.5 text-xs font-medium text-white"
                          >
                            {b.emoji && <span>{b.emoji}</span>}
                            <span>{b.label}</span>
                            <span className="opacity-80">↗</span>
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Recent Discord Posts */}
          <div className={`${card} space-y-3`}>
            <h3 className="text-sm font-semibold text-[#151717]">Recent Discord Posts</h3>
            {posts.length === 0 ? (
              <p className="text-xs text-[#6b7280]">No posts sent yet. Your sent cards will appear here for quick editing.</p>
            ) : (
              <div className="max-h-72 divide-y divide-[#ecedec] overflow-y-auto text-xs">
                {posts.map((post) => (
                  <div key={post.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#151717]">{post.title}</p>
                      <p className="truncate text-[#6b7280]">
                        {post.channel_label || "Discord"} · {Array.isArray(post.buttons) ? post.buttons.length : 0}{" "}
                        buttons · {new Date(post.created_at).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => loadPost(post)}
                        className="rounded-lg border border-[#ecedec] px-2.5 py-1 font-medium text-[#2d79f3] hover:bg-zinc-50"
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api("discord-poster/posts/delete", { id: post.id });
                          loadAll();
                        }}
                        className="rounded-lg p-1 text-red-500 hover:bg-red-50"
                        title="Delete log"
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
      </div>
    </div>
  );
}
