"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Ticket,
  Trash2,
  Upload,
} from "lucide-react";

type Props = {
  api: (path: string, body?: unknown) => Promise<any>;
  uploadImage: (file: File) => Promise<string>;
  inp: string;
  card: string;
  btn: string;
  ghost: string;
};

type SectionItem = { text: string; dividerAfter: boolean };
type TopicItem = { value: string; label: string; description?: string; emoji?: string };
type LinkBtn = { emoji?: string; label: string; url: string };
type ExtraTicketBtn = { panel_id: string; label: string; emoji?: string; style: number };
type WebhookPreset = { id: string; label: string; webhook_masked: string };

type PanelRow = {
  id: string;
  name: string;
  panel_type: "support" | "purchase";
  target_channel_id: string | null;
  target_webhook_masked?: string | null;
  sent_message_id: string | null;
  sender_name?: string;
  accent_color: string;
  title: string;
  banner_url: string | null;
  sections: SectionItem[];
  button_label: string;
  button_emoji: string;
  button_style?: number;
  extra_buttons?: ExtraTicketBtn[];
  link_buttons: LinkBtn[];
  modal_title: string;
  field1_label: string;
  field1_placeholder: string | null;
  field1_required: boolean;
  field2_label: string;
  field2_placeholder: string | null;
  field2_required: boolean;
  topics: TopicItem[];
  welcome_title: string;
  welcome_description: string;
  category_id: string | null;
};

type TicketRow = {
  id: string;
  ticket_number: number;
  panel_type: "support" | "purchase";
  guild_id: string;
  channel_id: string;
  creator_discord_id: string;
  creator_username: string;
  topic: string | null;
  field1_value: string | null;
  field2_value: string | null;
  claimed_by_id: string | null;
  claimed_by_name: string | null;
  status: "open" | "closed";
  closed_by_name: string | null;
  message_count: number;
  has_transcript: boolean;
  created_at: string;
  closed_at: string | null;
};

type GuildChannel = { id: string; name: string; type: number };
type GuildRole = { id: string; name: string; color: number };

const BUTTON_STYLES: Array<{ value: number; label: string; cls: string }> = [
  { value: 1, label: "Blurple", cls: "bg-[#5865F2] text-white" },
  { value: 3, label: "Green", cls: "bg-[#248046] text-white" },
  { value: 2, label: "Grey", cls: "bg-[#35373e] text-white" },
  { value: 4, label: "Red", cls: "bg-[#da373c] text-white" },
];

const FIXED_AVATAR_URL = "/images/kg-discord-avatar.jpg";

export default function DiscordTicketBotPanel({ api, uploadImage, inp, card, ghost }: Props) {
  const [subTab, setSubTab] = useState<"panels" | "tickets" | "setup">("panels");

  // Config state
  const [appId, setAppId] = useState("1583802496714014813");
  const [guildId, setGuildId] = useState("1384473347701604402");
  const [publicKey, setPublicKey] = useState("");
  const [botToken, setBotToken] = useState("");
  const [tokenMasked, setTokenMasked] = useState<string | null>(null);
  const [hasBotToken, setHasBotToken] = useState(false);

  const [supportCatId, setSupportCatId] = useState("");
  const [purchaseCatId, setPurchaseCatId] = useState("");
  const [logChannelId, setLogChannelId] = useState("");
  const [notifyChannelId, setNotifyChannelId] = useState("");
  const [staffRoleIds, setStaffRoleIds] = useState<string[]>([]);
  const [maxOpenPerUser, setMaxOpenPerUser] = useState(1);
  const [channelFormat, setChannelFormat] = useState("{prefix}-{number}-{username}");
  const [autoDmTranscript, setAutoDmTranscript] = useState(true);

  // Guild fetched lists & webhook presets
  const [guildName, setGuildName] = useState("");
  const [categories, setCategories] = useState<GuildChannel[]>([]);
  const [textChannels, setTextChannels] = useState<GuildChannel[]>([]);
  const [roles, setRoles] = useState<GuildRole[]>([]);
  const [webhookPresets, setWebhookPresets] = useState<WebhookPreset[]>([]);

  // Delivery via Webhook URL
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [newPresetLabel, setNewPresetLabel] = useState("");

  // Panels & tickets
  const [panels, setPanels] = useState<PanelRow[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [activePanelId, setActivePanelId] = useState<string>("");
  const [draft, setDraft] = useState<PanelRow | null>(null);
  const [previewMode, setPreviewMode] = useState<"panel" | "modal" | "welcome">("panel");

  const [busy, setBusy] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [originUrl, setOriginUrl] = useState("https://kg-redeem.vercel.app");

  useEffect(() => {
    if (typeof window !== "undefined") setOriginUrl(window.location.origin);
  }, []);

  const okFlash = (text: string) => {
    setErr("");
    setMsg(text);
  };
  const errFlash = (e: unknown) => {
    setMsg("");
    setErr((e as Error)?.message || "Request failed");
  };

  const loadAll = useCallback(async () => {
    try {
      const d = await api("discord-tickets");
      const c = d.config;
      if (c) {
        setAppId(c.application_id || "1583802496714014813");
        setGuildId(c.guild_id || "1384473347701604402");
        setPublicKey(c.public_key || "");
        setHasBotToken(Boolean(c.has_bot_token));
        setTokenMasked(c.bot_token_masked || null);
        setSupportCatId(c.support_category_id || "");
        setPurchaseCatId(c.purchase_category_id || "");
        setLogChannelId(c.log_channel_id || "");
        setNotifyChannelId(c.notify_channel_id || "");
        setStaffRoleIds(Array.isArray(c.staff_role_ids) ? c.staff_role_ids : []);
        setMaxOpenPerUser(c.max_open_per_user ?? 1);
        setChannelFormat(c.channel_name_format || "{prefix}-{number}-{username}");
        setAutoDmTranscript(Boolean(c.auto_dm_transcript ?? true));
      }
      setWebhookPresets(d.webhookPresets ?? []);
      const list = ((d.panels ?? []) as PanelRow[]).map((p) => ({
        ...p,
        sender_name: p.sender_name || "Kami Games Keys",
        button_style: p.button_style ?? 1,
        extra_buttons: Array.isArray(p.extra_buttons) ? p.extra_buttons : [],
        link_buttons: Array.isArray(p.link_buttons) ? p.link_buttons : [],
        sections: Array.isArray(p.sections) ? p.sections : [],
        topics: Array.isArray(p.topics) ? p.topics : [],
      }));
      setPanels(list);
      setTickets(d.tickets ?? []);
      if (list.length > 0) {
        setActivePanelId((prev) => {
          const picked =
            list.find((p) => p.id === prev) ||
            list.find((p) => (p.extra_buttons?.length ?? 0) > 0) ||
            list[0];
          setDraft(picked);
          return picked.id;
        });
      }
    } catch (e) {
      errFlash(e);
    }
  }, [api]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function saveWebhookPreset() {
    if (!newPresetLabel.trim() || !webhookUrl.trim()) {
      errFlash(new Error("Enter both a channel label (e.g. #support) and Webhook URL."));
      return;
    }
    setBusy(true);
    try {
      const d = await api("discord-poster/presets", { label: newPresetLabel, webhookUrl });
      setNewPresetLabel("");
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

  async function fetchGuildResources(targetGuildId?: string) {
    setBusy(true);
    try {
      const d = await api("discord-tickets/guild-info", { guildId: targetGuildId || guildId });
      setGuildName(d.guild?.name || "Connected Server");
      setCategories(d.categories ?? []);
      setTextChannels(d.textChannels ?? []);
      setRoles(d.roles ?? []);
      okFlash(`Connected to Discord server "${d.guild?.name}" (${(d.textChannels ?? []).length} channels loaded).`);
    } catch (e) {
      errFlash(e);
    } finally {
      setBusy(false);
    }
  }

  async function saveConfig() {
    setBusy(true);
    try {
      await api("discord-tickets/config", {
        application_id: appId,
        guild_id: guildId,
        public_key: publicKey,
        ...(botToken.trim() ? { bot_token: botToken.trim() } : {}),
        support_category_id: supportCatId || null,
        purchase_category_id: purchaseCatId || null,
        log_channel_id: logChannelId || null,
        notify_channel_id: notifyChannelId || null,
        staff_role_ids: staffRoleIds,
        max_open_per_user: maxOpenPerUser,
        channel_name_format: channelFormat,
        auto_dm_transcript: autoDmTranscript,
      });
      setBotToken("");
      await loadAll();
      okFlash("Saved Discord Ticket Bot configuration.");
    } catch (e) {
      errFlash(e);
    } finally {
      setBusy(false);
    }
  }

  async function savePanel(andSend = false) {
    if (!draft) return;
    setBusy(true);
    try {
      const saved = await api("discord-tickets/panels/save", {
        ...draft,
        sender_name: draft.sender_name || "Kami Games Keys",
        button_style: draft.button_style ?? 1,
        extra_buttons: draft.extra_buttons ?? [],
      });
      const savedPanel = saved.panel as PanelRow;
      if (andSend) {
        if (!selectedPresetId && !webhookUrl.trim()) {
          throw new Error("Select a saved Webhook preset or paste a Discord Webhook URL first.");
        }
        await api("discord-tickets/panels/send", {
          panelId: savedPanel.id,
          presetId: selectedPresetId || null,
          webhookUrl: selectedPresetId ? null : webhookUrl.trim(),
        });
        okFlash(`Saved & posted "${savedPanel.name}" via Discord Webhook URL!`);
      } else {
        okFlash(`Saved panel "${savedPanel.name}".`);
      }
      setActivePanelId(savedPanel.id);
      await loadAll();
    } catch (e) {
      errFlash(e);
    } finally {
      setBusy(false);
    }
  }

  async function createNewPanel(type: "purchase" | "support") {
    const newDraft = {
      id: null,
      name: type === "purchase" ? "Purchase Products" : "Support Panel",
      panel_type: type,
      target_channel_id: null,
      sender_name: "Kami Games Keys",
      accent_color: type === "purchase" ? "#e50914" : "#6c5ce7",
      title: type === "purchase" ? "PURCHASE PRODUCTS" : "KG Keys Support",
      banner_url: null,
      sections: [
        {
          text:
            type === "purchase"
              ? "- Instant Key Delivery\n- Keys Available in STOCK\n\n### Payments we accept\n- Card / Gift Card / Crypto"
              : "### 🎟️ Need help with KG Keys?\nOpen a ticket and our support team will assist you right away.",
          dividerAfter: false,
        },
      ],
      button_label: type === "purchase" ? "Purchase" : "Support",
      button_emoji: type === "purchase" ? "🛒" : "🎟️",
      button_style: type === "purchase" ? 3 : 1,
      extra_buttons: [],
      link_buttons: [{ emoji: "🌐", label: "kg-redeem.vercel.app", url: "https://kg-redeem.vercel.app" }],
      modal_title: type === "purchase" ? "Purchase Ticket Information" : "Open a ticket",
      field1_label: type === "purchase" ? "What do you wanna buy?" : "Order / Key / Product (optional)",
      field1_placeholder: type === "purchase" ? "e.g. Spotify Lifetime ($19.99)" : "Key or product name",
      field1_required: type === "purchase",
      field2_label: type === "purchase" ? "Payment method (optional)" : "How can we help?",
      field2_placeholder: type === "purchase" ? "Card / Crypto / Gift Card" : "Describe your issue",
      field2_required: type !== "purchase",
      topics:
        type === "support"
          ? [
              { value: "General question", label: "General question", description: "Questions before you start", emoji: "❓" },
              { value: "Key redemption", label: "Key redemption", description: "Activation & TV login help", emoji: "🔑" },
              { value: "Account replacement", label: "Account replacement", description: "Warranty swap help", emoji: "🔄" },
            ]
          : [],
      welcome_title: type === "purchase" ? "You opened Purchase Products ticket" : "Support Ticket Opened",
      welcome_description: "Staff will be with you shortly, please enter the details.",
      category_id: null,
    };
    setBusy(true);
    try {
      const res = await api("discord-tickets/panels/save", newDraft);
      setActivePanelId(res.panel.id);
      await loadAll();
      okFlash(`Created new ${type} panel.`);
    } catch (e) {
      errFlash(e);
    } finally {
      setBusy(false);
    }
  }

  async function downloadTranscript(ticketId: string) {
    try {
      const d = await api(`discord-tickets/transcript?id=${encodeURIComponent(ticketId)}`);
      const blob = new Blob([d.html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = d.filename || "transcript.html";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      errFlash(e);
    }
  }

  const interactionsUrl = `${originUrl}/api/discord/interactions`;
  const openCount = tickets.filter((t) => t.status === "open").length;
  const closedCount = tickets.filter((t) => t.status === "closed").length;

  const btnStyleClass = (style?: number) =>
    BUTTON_STYLES.find((s) => s.value === Number(style))?.cls || "bg-[#5865F2] text-white";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-semibold text-white">
            <Ticket className="h-6 w-6 text-[#5865F2]" />
            Discord Ticket Bot
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Send ONE combined Purchase + Support panel (or custom modals) via Discord Webhook URL, with private channels, Claim/Close, Member controls & transcripts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab("panels")}
            className={`rounded-[10px] px-4 py-2 text-xs font-semibold transition ${
              subTab === "panels" ? "bg-white text-[#151717]" : "border border-white/15 bg-white/5 text-white hover:bg-white/10"
            }`}
          >
            Panels & Forms
          </button>
          <button
            type="button"
            onClick={() => setSubTab("tickets")}
            className={`rounded-[10px] px-4 py-2 text-xs font-semibold transition ${
              subTab === "tickets" ? "bg-white text-[#151717]" : "border border-white/15 bg-white/5 text-white hover:bg-white/10"
            }`}
          >
            Tickets ({openCount} Open)
          </button>
          <button
            type="button"
            onClick={() => setSubTab("setup")}
            className={`rounded-[10px] px-4 py-2 text-xs font-semibold transition ${
              subTab === "setup" ? "bg-white text-[#151717]" : "border border-white/15 bg-white/5 text-white hover:bg-white/10"
            }`}
          >
            Bot Setup {hasBotToken && publicKey ? "✓" : "⚠️"}
          </button>
        </div>
      </div>

      {(!hasBotToken || !publicKey) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 shrink-0 text-amber-300" />
            <span>
              <strong>2 items needed to go live:</strong> Open <strong>Bot Setup</strong> and paste your Discord App{" "}
              <strong>Public Key</strong> and <strong>Bot Token</strong>, then set your Discord Interactions URL.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSubTab("setup")}
            className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-black hover:bg-amber-300"
          >
            Open Bot Setup →
          </button>
        </div>
      )}

      {msg && (
        <p className="rounded-[12px] border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">{msg}</p>
      )}
      {err && <p className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{err}</p>}

      {/* SUBTAB 1: PANELS & MODALS */}
      {subTab === "panels" && draft && (
        <div className="space-y-4">
          {/* Panel Picker Bar */}
          <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
            <div className="flex flex-wrap items-center gap-2">
              {panels.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setActivePanelId(p.id);
                    setDraft(p);
                  }}
                  className={`rounded-[10px] px-3.5 py-2 text-xs font-semibold transition ${
                    activePanelId === p.id
                      ? "bg-[#151717] text-white"
                      : "border border-[#ecedec] bg-[#fafafa] text-[#151717] hover:bg-zinc-100"
                  }`}
                >
                  {p.panel_type === "purchase" ? "🛒 " : "🎟️ "}
                  {p.name}
                  {(p.extra_buttons?.length ?? 0) > 0 ? ` (+${p.extra_buttons!.length})` : ""}
                </button>
              ))}
              <button
                type="button"
                disabled={busy}
                onClick={() => createNewPanel("purchase")}
                className={`${ghost} inline-flex items-center gap-1 text-xs`}
              >
                <Plus className="h-3.5 w-3.5" /> New Purchase Config
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => createNewPanel("support")}
                className={`${ghost} inline-flex items-center gap-1 text-xs`}
              >
                <Plus className="h-3.5 w-3.5" /> New Support Panel
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={busy} onClick={() => savePanel(false)} className={ghost}>
                Save Draft
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => savePanel(true)}
                className="inline-flex h-[40px] items-center gap-1.5 rounded-[10px] bg-[#5865F2] px-4 text-xs font-semibold text-white hover:bg-[#4752C4] disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" /> Send via Webhook URL
              </button>
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-12">
            {/* LEFT: EDITOR */}
            <div className={`${card} space-y-4 xl:col-span-7`}>
              {/* Discord Webhook URL Delivery */}
              <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-indigo-950">
                    Target Discord Webhook URL (posts with KG Avatar + interactive Purchase/Support buttons)
                  </span>
                  {draft.target_webhook_masked && (
                    <span className="font-mono text-[11px] text-indigo-700">Last sent: {draft.target_webhook_masked}</span>
                  )}
                </div>

                <select
                  value={selectedPresetId}
                  onChange={(e) => setSelectedPresetId(e.target.value)}
                  className={`${inp} w-full bg-white text-xs`}
                >
                  <option value="">Paste Discord Webhook URL below…</option>
                  {webhookPresets.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.label} ({pr.webhook_masked.slice(-14)})
                    </option>
                  ))}
                </select>

                {!selectedPresetId && (
                  <div className="grid gap-2 sm:grid-cols-3">
                    <input
                      type="url"
                      value={webhookUrl}
                      onChange={(e) => setWebhookUrl(e.target.value)}
                      placeholder="https://discord.com/api/webhooks/..."
                      className={`${inp} bg-white font-mono text-xs sm:col-span-2`}
                    />
                    <div className="flex gap-1.5">
                      <input
                        value={newPresetLabel}
                        onChange={(e) => setNewPresetLabel(e.target.value)}
                        placeholder="#tickets"
                        className={`${inp} min-w-0 flex-1 bg-white text-xs`}
                      />
                      <button type="button" disabled={busy} onClick={saveWebhookPreset} className={ghost}>
                        Save
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Panel Name, Sender, Layout, Color */}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Panel Name (in Admin)</span>
                  <input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className={`${inp} w-full`}
                  />
                </label>

                <div className="flex items-center gap-2.5 rounded-[10px] border-[1.5px] border-[#ecedec] bg-[#fafafa] px-3 py-1.5">
                  <img src={FIXED_AVATAR_URL} alt="KG" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10px] font-semibold uppercase text-[#6b7280]">Fixed KG Avatar</span>
                    <input
                      value={draft.sender_name || "Kami Games Keys"}
                      onChange={(e) => setDraft({ ...draft, sender_name: e.target.value })}
                      className="w-full border-0 bg-transparent text-sm font-semibold text-[#151717] outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Panel Layout Mode</span>
                  <select
                    value={draft.panel_type}
                    onChange={(e) => setDraft({ ...draft, panel_type: e.target.value as "support" | "purchase" })}
                    className={`${inp} w-full`}
                  >
                    <option value="support">🎟️ V2 Card (Top Banner + Dividers)</option>
                    <option value="purchase">🛒 Classic Product / Ticket Embed</option>
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Accent Border Color</span>
                  <div className="flex h-[42px] items-center gap-2 rounded-[10px] border-[1.5px] border-[#ecedec] px-2.5">
                    <input
                      type="color"
                      value={draft.accent_color}
                      onChange={(e) => setDraft({ ...draft, accent_color: e.target.value })}
                      className="h-7 w-9 cursor-pointer border-0 bg-transparent p-0"
                    />
                    <span className="font-mono text-xs text-[#6b7280]">{draft.accent_color.toUpperCase()}</span>
                  </div>
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#6b7280]">
                    Private Ticket Category (Override)
                  </span>
                  {categories.length > 0 ? (
                    <select
                      value={draft.category_id || ""}
                      onChange={(e) => setDraft({ ...draft, category_id: e.target.value || null })}
                      className={`${inp} w-full`}
                    >
                      <option value="">Default {draft.panel_type} category</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          📂 {c.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={draft.category_id || ""}
                      onChange={(e) => setDraft({ ...draft, category_id: e.target.value || null })}
                      placeholder="Use default category"
                      className={`${inp} w-full font-mono text-xs`}
                    />
                  )}
                </label>
              </div>

              {/* Banner */}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Embed Title</span>
                  <input
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className={`${inp} w-full`}
                  />
                </label>
                <div className="space-y-1">
                  <span className="block text-xs font-semibold text-[#6b7280]">Banner Image URL / Upload</span>
                  <div className="flex gap-1.5">
                    <input
                      value={draft.banner_url || ""}
                      onChange={(e) => setDraft({ ...draft, banner_url: e.target.value })}
                      placeholder="Any image URL or Upload"
                      className={`${inp} min-w-0 flex-1 text-xs`}
                    />
                    <label className={`${ghost} inline-flex cursor-pointer items-center gap-1 text-xs`}>
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingBanner ? "…" : "Upload"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          setUploadingBanner(true);
                          try {
                            const url = await uploadImage(f);
                            setDraft((prev) => (prev ? { ...prev, banner_url: url } : prev));
                            okFlash("Uploaded panel banner image.");
                          } catch (ex) {
                            errFlash(ex);
                          } finally {
                            setUploadingBanner(false);
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* MULTI-BUTTON EDITOR ON ONE CARD (Purchase + Support together!) */}
              <div className="space-y-3 rounded-xl border border-[#ecedec] bg-[#fafafa] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#151717]">
                    Interactive Ticket Buttons on This Card (e.g. Purchase + Support together)
                  </span>
                  {(draft.extra_buttons?.length ?? 0) < 3 && panels.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const other = panels.find((p) => p.id !== draft.id) || panels[0];
                        setDraft({
                          ...draft,
                          extra_buttons: [
                            ...(draft.extra_buttons ?? []),
                            {
                              panel_id: other.id,
                              label: other.button_label || other.name,
                              emoji: other.button_emoji || "🛒",
                              style: other.panel_type === "purchase" ? 3 : 1,
                            },
                          ],
                        });
                      }}
                      className="text-xs font-semibold text-[#2d79f3] hover:underline"
                    >
                      + Add Button on Same Panel
                    </button>
                  )}
                </div>

                {/* Extra Buttons (rendered first so Purchase + Support can sit cleanly in order) */}
                {(draft.extra_buttons ?? []).map((eb, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-1.5 rounded-lg border border-[#ecedec] bg-white p-2">
                    <input
                      value={eb.emoji || ""}
                      onChange={(e) => {
                        const next = [...(draft.extra_buttons ?? [])];
                        next[idx] = { ...next[idx], emoji: e.target.value };
                        setDraft({ ...draft, extra_buttons: next });
                      }}
                      placeholder="🛒"
                      className="col-span-2 h-8 rounded border border-[#ecedec] text-center text-xs"
                    />
                    <input
                      value={eb.label}
                      onChange={(e) => {
                        const next = [...(draft.extra_buttons ?? [])];
                        next[idx] = { ...next[idx], label: e.target.value };
                        setDraft({ ...draft, extra_buttons: next });
                      }}
                      placeholder="Button label"
                      className="col-span-3 h-8 rounded border border-[#ecedec] px-2 text-xs font-semibold"
                    />
                    <select
                      value={eb.style}
                      onChange={(e) => {
                        const next = [...(draft.extra_buttons ?? [])];
                        next[idx] = { ...next[idx], style: Number(e.target.value) };
                        setDraft({ ...draft, extra_buttons: next });
                      }}
                      className="col-span-2 h-8 rounded border border-[#ecedec] px-1.5 text-xs"
                    >
                      {BUTTON_STYLES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={eb.panel_id}
                      onChange={(e) => {
                        const next = [...(draft.extra_buttons ?? [])];
                        next[idx] = { ...next[idx], panel_id: e.target.value };
                        setDraft({ ...draft, extra_buttons: next });
                      }}
                      className="col-span-4 h-8 rounded border border-[#ecedec] px-1.5 text-xs"
                    >
                      {panels.map((p) => (
                        <option key={p.id} value={p.id}>
                          Modal: {p.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          extra_buttons: (draft.extra_buttons ?? []).filter((_, i) => i !== idx),
                        })
                      }
                      className="col-span-1 h-8 rounded bg-red-50 text-xs font-bold text-red-600"
                    >
                      ×
                    </button>
                  </div>
                ))}

                {/* Main button of this panel */}
                <div className="grid grid-cols-12 items-center gap-1.5 rounded-lg border border-indigo-200 bg-white p-2">
                  <input
                    value={draft.button_emoji}
                    onChange={(e) => setDraft({ ...draft, button_emoji: e.target.value })}
                    placeholder="🎟️"
                    className="col-span-2 h-8 rounded border border-[#ecedec] text-center text-xs"
                  />
                  <input
                    value={draft.button_label}
                    onChange={(e) => setDraft({ ...draft, button_label: e.target.value })}
                    placeholder="Support / Open a ticket"
                    className="col-span-3 h-8 rounded border border-[#ecedec] px-2 text-xs font-semibold"
                  />
                  <select
                    value={draft.button_style ?? 1}
                    onChange={(e) => setDraft({ ...draft, button_style: Number(e.target.value) })}
                    className="col-span-2 h-8 rounded border border-[#ecedec] px-1.5 text-xs"
                  >
                    {BUTTON_STYLES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <span className="col-span-5 truncate px-2 text-xs text-[#6b7280]">
                    Opens this panel&apos;s Modal ({draft.modal_title})
                  </span>
                </div>
              </div>

              {/* Website / Custom Site URL Link Buttons */}
              <div className="space-y-2.5 rounded-xl border border-[#ecedec] bg-[#fafafa] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#151717]">
                    Site URL & Link Buttons (up to 4)
                  </span>
                  {draft.link_buttons.length < 4 && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          link_buttons: [
                            ...draft.link_buttons,
                            { emoji: "🌐", label: "Visit Website", url: "https://kg-redeem.vercel.app" },
                          ],
                        })
                      }
                      className="text-xs font-semibold text-[#2d79f3] hover:underline"
                    >
                      + Add Site URL Button
                    </button>
                  )}
                </div>
                {draft.link_buttons.length === 0 ? (
                  <p className="text-[11px] text-[#6b7280]">No site link buttons added yet.</p>
                ) : (
                  <div className="space-y-2">
                    {draft.link_buttons.map((lb, idx) => (
                      <div key={idx} className="grid grid-cols-12 items-center gap-1.5 rounded-lg border border-[#ecedec] bg-white p-2">
                        <input
                          value={lb.emoji || ""}
                          onChange={(e) => {
                            const next = [...draft.link_buttons];
                            next[idx] = { ...next[idx], emoji: e.target.value };
                            setDraft({ ...draft, link_buttons: next });
                          }}
                          placeholder="🌐"
                          className="col-span-2 h-8 rounded border border-[#ecedec] text-center text-xs"
                        />
                        <input
                          value={lb.label}
                          onChange={(e) => {
                            const next = [...draft.link_buttons];
                            next[idx] = { ...next[idx], label: e.target.value };
                            setDraft({ ...draft, link_buttons: next });
                          }}
                          placeholder="Button Text (e.g. Site)"
                          className="col-span-4 h-8 rounded border border-[#ecedec] px-2 text-xs font-semibold"
                        />
                        <input
                          value={lb.url}
                          onChange={(e) => {
                            const next = [...draft.link_buttons];
                            next[idx] = { ...next[idx], url: e.target.value };
                            setDraft({ ...draft, link_buttons: next });
                          }}
                          placeholder="https://yoursite.com"
                          className="col-span-5 h-8 rounded border border-[#ecedec] px-2 font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              link_buttons: draft.link_buttons.filter((_, i) => i !== idx),
                            })
                          }
                          className="col-span-1 h-8 rounded bg-red-50 text-xs font-bold text-red-600"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Sections Editor */}
              <div className="space-y-2 rounded-xl border border-[#ecedec] bg-[#fafafa] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#151717]">
                    Card Content Sections {draft.panel_type === "support" ? "& Horizontal Dividers" : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({ ...draft, sections: [...draft.sections, { text: "**New Section**\nDetails...", dividerAfter: false }] })
                    }
                    className="text-xs font-semibold text-[#2d79f3] hover:underline"
                  >
                    + Add Section
                  </button>
                </div>
                {draft.sections.map((sec, i) => (
                  <div key={i} className="space-y-1.5 rounded-lg border border-[#ecedec] bg-white p-2.5">
                    <div className="flex items-center justify-between text-[11px] text-[#6b7280]">
                      <span className="font-semibold">Section {i + 1}</span>
                      <div className="flex items-center gap-3">
                        {draft.panel_type === "support" && (
                          <label className="inline-flex cursor-pointer items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={sec.dividerAfter}
                              onChange={(e) => {
                                const next = [...draft.sections];
                                next[i] = { ...next[i], dividerAfter: e.target.checked };
                                setDraft({ ...draft, sections: next });
                              }}
                            />
                            Divider below
                          </label>
                        )}
                        {draft.sections.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({ ...draft, sections: draft.sections.filter((_, idx) => idx !== i) })
                            }
                            className="text-red-600 hover:underline"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      value={sec.text}
                      onChange={(e) => {
                        const next = [...draft.sections];
                        next[i] = { ...next[i], text: e.target.value };
                        setDraft({ ...draft, sections: next });
                      }}
                      className="w-full rounded-lg border border-[#ecedec] p-2 font-mono text-xs outline-none focus:border-[#2d79f3]"
                    />
                  </div>
                ))}
              </div>

              {/* Modal Form Builder */}
              <div className="space-y-3 rounded-xl border border-[#ecedec] bg-[#fafafa] p-3.5">
                <span className="block text-xs font-semibold text-[#151717]">
                  Modal Form & Welcome Embed Configuration (for &quot;{draft.button_label}&quot; button)
                </span>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold text-[#6b7280]">Modal Popup Title</span>
                    <input
                      value={draft.modal_title}
                      onChange={(e) => setDraft({ ...draft, modal_title: e.target.value })}
                      className={`${inp} w-full text-xs`}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold text-[#6b7280]">Private Welcome Title</span>
                    <input
                      value={draft.welcome_title}
                      onChange={(e) => setDraft({ ...draft, welcome_title: e.target.value })}
                      className={`${inp} w-full text-xs`}
                    />
                  </label>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1.5 rounded-lg border border-[#ecedec] bg-white p-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[#151717]">Question 1</span>
                      <label className="inline-flex cursor-pointer items-center gap-1">
                        <input
                          type="checkbox"
                          checked={draft.field1_required}
                          onChange={(e) => setDraft({ ...draft, field1_required: e.target.checked })}
                        />
                        Required
                      </label>
                    </div>
                    <input
                      value={draft.field1_label}
                      onChange={(e) => setDraft({ ...draft, field1_label: e.target.value })}
                      placeholder="Question 1 Label"
                      className={`${inp} w-full text-xs`}
                    />
                    <input
                      value={draft.field1_placeholder || ""}
                      onChange={(e) => setDraft({ ...draft, field1_placeholder: e.target.value })}
                      placeholder="Placeholder helper text"
                      className={`${inp} w-full text-xs`}
                    />
                  </div>

                  <div className="space-y-1.5 rounded-lg border border-[#ecedec] bg-white p-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[#151717]">Question 2 (blank = hidden)</span>
                      <label className="inline-flex cursor-pointer items-center gap-1">
                        <input
                          type="checkbox"
                          checked={draft.field2_required}
                          onChange={(e) => setDraft({ ...draft, field2_required: e.target.checked })}
                        />
                        Required
                      </label>
                    </div>
                    <input
                      value={draft.field2_label}
                      onChange={(e) => setDraft({ ...draft, field2_label: e.target.value })}
                      placeholder="Question 2 Label"
                      className={`${inp} w-full text-xs`}
                    />
                    <input
                      value={draft.field2_placeholder || ""}
                      onChange={(e) => setDraft({ ...draft, field2_placeholder: e.target.value })}
                      placeholder="Placeholder helper text"
                      className={`${inp} w-full text-xs`}
                    />
                  </div>
                </div>

                {draft.panel_type === "support" && (
                  <div className="space-y-2 rounded-lg border border-[#ecedec] bg-white p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[#151717]">
                        Modal Topic Dropdown Options ({draft.topics.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            topics: [
                              ...draft.topics,
                              { value: "Other", label: "Other", description: "General inquiry", emoji: "💬" },
                            ],
                          })
                        }
                        className="text-[11px] font-semibold text-[#2d79f3] hover:underline"
                      >
                        + Add Topic
                      </button>
                    </div>
                    {draft.topics.map((t, i) => (
                      <div key={i} className="grid grid-cols-12 gap-1.5">
                        <input
                          value={t.emoji || ""}
                          onChange={(e) => {
                            const next = [...draft.topics];
                            next[i] = { ...next[i], emoji: e.target.value };
                            setDraft({ ...draft, topics: next });
                          }}
                          className="col-span-2 h-8 rounded border border-[#ecedec] text-center text-xs"
                        />
                        <input
                          value={t.label}
                          onChange={(e) => {
                            const next = [...draft.topics];
                            next[i] = { ...next[i], label: e.target.value, value: e.target.value };
                            setDraft({ ...draft, topics: next });
                          }}
                          placeholder="Topic name"
                          className="col-span-4 h-8 rounded border border-[#ecedec] px-2 text-xs"
                        />
                        <input
                          value={t.description || ""}
                          onChange={(e) => {
                            const next = [...draft.topics];
                            next[i] = { ...next[i], description: e.target.value };
                            setDraft({ ...draft, topics: next });
                          }}
                          placeholder="Description"
                          className="col-span-5 h-8 rounded border border-[#ecedec] px-2 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setDraft({ ...draft, topics: draft.topics.filter((_, idx) => idx !== i) })}
                          className="col-span-1 h-8 rounded bg-red-50 text-xs font-bold text-red-600"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold text-[#6b7280]">Welcome Message Inside New Ticket</span>
                  <input
                    value={draft.welcome_description}
                    onChange={(e) => setDraft({ ...draft, welcome_description: e.target.value })}
                    className={`${inp} w-full text-xs`}
                  />
                </label>
              </div>
            </div>

            {/* RIGHT: LIVE PREVIEW */}
            <div className="space-y-4 xl:col-span-5">
              <div className="rounded-[20px] border border-white/10 bg-[#1a1c20] p-4 text-[#dbdee1] shadow-2xl">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white">Live Discord Preview</span>
                  <div className="flex gap-1">
                    {(["panel", "modal", "welcome"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPreviewMode(m)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold capitalize ${
                          previewMode === m ? "bg-[#5865F2] text-white" : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {previewMode === "panel" && (
                  <div className="flex items-start gap-3">
                    <img
                      src={FIXED_AVATAR_URL}
                      alt="KG"
                      className="h-9 w-9 shrink-0 rounded-full object-cover"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-semibold text-white">{draft.sender_name || "Kami Games Keys"}</span>
                        <span className="rounded bg-[#5865F2] px-1 text-[10px] font-bold text-white">APP</span>
                      </div>
                      <div className="rounded-xl bg-[#242429] p-4" style={{ borderLeft: `4px solid ${draft.accent_color}` }}>
                        {draft.banner_url && (
                          <img src={draft.banner_url} alt="" className="mb-3 max-h-40 w-full rounded-lg object-cover" />
                        )}
                        {draft.panel_type === "purchase" && draft.title && (
                          <h3 className="mb-2 text-sm font-bold text-white">{draft.title}</h3>
                        )}
                        <div className="space-y-2 text-xs leading-relaxed">
                          {draft.sections.map((s, idx) => (
                            <div key={idx}>
                              <pre className="whitespace-pre-wrap font-sans">{s.text}</pre>
                              {draft.panel_type === "support" && s.dividerAfter && (
                                <div className="my-2.5 h-px bg-[#35363d]" />
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {(draft.extra_buttons ?? []).map((eb, i) => (
                            <span
                              key={i}
                              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold ${btnStyleClass(eb.style)}`}
                            >
                              {eb.emoji && <span>{eb.emoji}</span>}
                              <span>{eb.label}</span>
                            </span>
                          ))}
                          <span
                            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold ${btnStyleClass(
                              draft.button_style
                            )}`}
                          >
                            <span>{draft.button_emoji}</span>
                            <span>{draft.button_label}</span>
                          </span>
                          {draft.link_buttons.map((b, i) => (
                            <span key={i} className="inline-flex items-center gap-1 rounded bg-[#35373e] px-3 py-1.5 text-xs text-white">
                              {b.emoji && <span>{b.emoji}</span>}
                              <span>{b.label}</span> ↗
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {previewMode === "modal" && (
                  <div className="rounded-xl border border-[#3c3e47] bg-[#242429] p-4">
                    <h4 className="mb-3 text-sm font-bold text-white">{draft.modal_title}</h4>
                    {draft.panel_type === "support" && draft.topics.length > 0 && (
                      <div className="mb-3">
                        <span className="mb-1 block text-xs font-semibold text-white">Topic *</span>
                        <div className="rounded border border-[#3a3c45] bg-[#1b1c20] px-3 py-2 text-xs text-zinc-400">
                          Pick a topic ({draft.topics.length} options) ▾
                        </div>
                      </div>
                    )}
                    {draft.field1_label && (
                      <div className="mb-3">
                        <span className="mb-1 block text-xs font-semibold text-white">
                          {draft.field1_label} {draft.field1_required ? "*" : ""}
                        </span>
                        <div className="rounded border border-[#3a3c45] bg-[#1b1c20] px-3 py-2 text-xs text-zinc-500">
                          {draft.field1_placeholder || "Customer input..."}
                        </div>
                      </div>
                    )}
                    {draft.field2_label && (
                      <div>
                        <span className="mb-1 block text-xs font-semibold text-white">
                          {draft.field2_label} {draft.field2_required ? "*" : ""}
                        </span>
                        <div className="rounded border border-[#3a3c45] bg-[#1b1c20] px-3 py-4 text-xs text-zinc-500">
                          {draft.field2_placeholder || "Customer input..."}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {previewMode === "welcome" && (
                  <div className="space-y-2.5">
                    <div className="text-xs">
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-300">@Support</span>{" "}
                      <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-indigo-300">@Customer</span>
                    </div>
                    <div className="rounded-lg bg-[#2b2d31] p-3.5" style={{ borderLeft: `4px solid ${draft.accent_color}` }}>
                      <h4 className="text-sm font-bold text-white">{draft.welcome_title}</h4>
                      <p className="mt-1 text-xs text-[#b5bac1]">{draft.welcome_description}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold text-white">
                      <span className="rounded bg-[#248046] px-2.5 py-1">✋ Claim</span>
                      <span className="rounded bg-[#da373c] px-2.5 py-1">🔒 Close</span>
                      <span className="rounded bg-[#35373e] px-2.5 py-1">➕ Add Member</span>
                      <span className="rounded bg-[#35373e] px-2.5 py-1">➖ Remove Member</span>
                      <span className="rounded bg-[#5865F2] px-2.5 py-1">📩 DM Transcript</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: LIVE TICKETS & TRANSCRIPTS */}
      {subTab === "tickets" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className={card}>
              <p className="text-xs font-semibold text-[#6b7280]">Open Tickets</p>
              <p className="mt-1 text-2xl font-bold text-[#151717]">{openCount}</p>
            </div>
            <div className={card}>
              <p className="text-xs font-semibold text-[#6b7280]">Closed Tickets</p>
              <p className="mt-1 text-2xl font-bold text-[#151717]">{closedCount}</p>
            </div>
            <div className={card}>
              <p className="text-xs font-semibold text-[#6b7280]">Total Stored Tickets</p>
              <p className="mt-1 text-2xl font-bold text-[#151717]">{tickets.length}</p>
            </div>
          </div>

          <div className={`${card} overflow-x-auto`}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#151717]">Discord Ticket History & Transcripts</h3>
              <button type="button" onClick={loadAll} className={`${ghost} inline-flex items-center gap-1 text-xs`}>
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </button>
            </div>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#ecedec] text-[#6b7280]">
                  <th className="p-2.5">Ticket</th>
                  <th className="p-2.5">Type</th>
                  <th className="p-2.5">Customer</th>
                  <th className="p-2.5">Topic / Info</th>
                  <th className="p-2.5">Claimed By</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {tickets.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-[#6b7280]">
                      No Discord tickets opened yet.
                    </td>
                  </tr>
                ) : (
                  tickets.map((t) => (
                    <tr key={t.id} className="border-b border-[#f3f3f4]">
                      <td className="p-2.5 font-mono font-bold text-[#151717]">
                        #{String(t.ticket_number).padStart(4, "0")}
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            t.panel_type === "purchase" ? "bg-red-50 text-red-700" : "bg-indigo-50 text-indigo-700"
                          }`}
                        >
                          {t.panel_type === "purchase" ? "Purchase" : "Support"}
                        </span>
                      </td>
                      <td className="p-2.5">@{t.creator_username}</td>
                      <td className="max-w-xs truncate p-2.5 text-[#6b7280]">
                        {t.topic || t.field1_value || "—"}
                      </td>
                      <td className="p-2.5">{t.claimed_by_name || "Unclaimed"}</td>
                      <td className="p-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            t.status === "open" ? "bg-emerald-50 text-emerald-700" : "bg-zinc-100 text-zinc-700"
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="p-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {t.status === "open" && (
                            <>
                              <a
                                href={`https://discord.com/channels/${t.guild_id}/${t.channel_id}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-[#ecedec] px-2 py-1 font-medium text-[#2d79f3] hover:bg-zinc-50"
                              >
                                <ExternalLink className="h-3 w-3" /> Open
                              </a>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!confirm("Close this Discord ticket and save transcript?")) return;
                                  setBusy(true);
                                  try {
                                    await api("discord-tickets/tickets/close", { id: t.id });
                                    await loadAll();
                                    okFlash(`Closed Ticket #${String(t.ticket_number).padStart(4, "0")}.`);
                                  } catch (e) {
                                    errFlash(e);
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="rounded-lg bg-red-50 px-2 py-1 font-medium text-red-600 hover:bg-red-100"
                              >
                                Close
                              </button>
                            </>
                          )}
                          {t.has_transcript && (
                            <button
                              type="button"
                              onClick={() => downloadTranscript(t.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#ecedec] px-2 py-1 font-medium text-[#151717] hover:bg-zinc-50"
                            >
                              <Download className="h-3 w-3" /> .HTML
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 3: BOT SETUP & PERMISSIONS */}
      {subTab === "setup" && (
        <div className="grid gap-6 xl:grid-cols-2">
          <div className={`${card} space-y-4`}>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-[#151717]">
                <ShieldCheck className="h-4 w-4 text-[#5865F2]" />
                Discord App Credentials & Endpoint
              </h3>
              <button
                type="button"
                disabled={busy}
                onClick={saveConfig}
                className="rounded-[10px] bg-[#151717] px-4 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-60"
              >
                Save Credentials
              </button>
            </div>

            <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950">
              <span className="mb-1 block font-semibold">
                1. Copy this Interactions Endpoint URL into Discord Developer Portal → General Information:
              </span>
              <div className="flex items-center gap-2">
                <input readOnly value={interactionsUrl} className={`${inp} flex-1 bg-white font-mono text-xs`} />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(interactionsUrl);
                    okFlash("Copied Interactions Endpoint URL.");
                  }}
                  className={ghost}
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Application ID</span>
                <input value={appId} onChange={(e) => setAppId(e.target.value)} className={`${inp} w-full font-mono text-xs`} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Server (Guild) ID</span>
                <input value={guildId} onChange={(e) => setGuildId(e.target.value)} className={`${inp} w-full font-mono text-xs`} />
              </label>
            </div>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6b7280]">
                Public Key (64-char hex from Discord Portal → General Information)
              </span>
              <input
                value={publicKey}
                onChange={(e) => setPublicKey(e.target.value)}
                placeholder="e.g. 9f2c8d..."
                className={`${inp} w-full font-mono text-xs`}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6b7280]">
                Bot Token {tokenMasked ? `(Saved: ${tokenMasked})` : "(from Discord Portal → Bot → Reset Token)"}
              </span>
              <input
                type="password"
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
                placeholder={hasBotToken ? "Leave blank to keep existing encrypted token" : "Paste Bot Token..."}
                className={`${inp} w-full font-mono text-xs`}
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <a
                href={`https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(appId)}&permissions=805432336&scope=bot`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#5865F2] hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Invite Bot to Server (Required Permissions)
              </a>
              <button type="button" disabled={busy} onClick={() => fetchGuildResources()} className={ghost}>
                <RefreshCw className="mr-1 inline h-3.5 w-3.5" />
                {guildName ? `Connected: ${guildName}` : "Test & Load Channels / Roles"}
              </button>
            </div>
          </div>

          <div className={`${card} space-y-4`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#151717]">Categories, Logs & Staff Roles</h3>
              <button
                type="button"
                disabled={busy}
                onClick={saveConfig}
                className="rounded-[10px] bg-[#5865F2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4752C4] disabled:opacity-60"
              >
                <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" /> Save Routing
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Support Ticket Category</span>
                {categories.length > 0 ? (
                  <select value={supportCatId} onChange={(e) => setSupportCatId(e.target.value)} className={`${inp} w-full`}>
                    <option value="">Select category…</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        📂 {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={supportCatId}
                    onChange={(e) => setSupportCatId(e.target.value)}
                    placeholder="Category ID"
                    className={`${inp} w-full font-mono text-xs`}
                  />
                )}
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Purchase Ticket Category</span>
                {categories.length > 0 ? (
                  <select value={purchaseCatId} onChange={(e) => setPurchaseCatId(e.target.value)} className={`${inp} w-full`}>
                    <option value="">Same as Support Category</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        📂 {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={purchaseCatId}
                    onChange={(e) => setPurchaseCatId(e.target.value)}
                    placeholder="Category ID (optional)"
                    className={`${inp} w-full font-mono text-xs`}
                  />
                )}
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Staff Log & Transcript Channel</span>
                {textChannels.length > 0 ? (
                  <select value={logChannelId} onChange={(e) => setLogChannelId(e.target.value)} className={`${inp} w-full`}>
                    <option value="">Select log channel…</option>
                    {textChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={logChannelId}
                    onChange={(e) => setLogChannelId(e.target.value)}
                    placeholder="Channel ID"
                    className={`${inp} w-full font-mono text-xs`}
                  />
                )}
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">New Ticket Staff Alert Channel</span>
                {textChannels.length > 0 ? (
                  <select value={notifyChannelId} onChange={(e) => setNotifyChannelId(e.target.value)} className={`${inp} w-full`}>
                    <option value="">None (only ping inside ticket)</option>
                    {textChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={notifyChannelId}
                    onChange={(e) => setNotifyChannelId(e.target.value)}
                    placeholder="Channel ID (optional)"
                    className={`${inp} w-full font-mono text-xs`}
                  />
                )}
              </label>
            </div>

            {/* Staff Roles */}
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#6b7280]">
                Admin / Support Roles (Pinged on open, granted ticket access & admin button permissions)
              </span>
              {roles.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#ecedec] bg-[#fafafa] p-2.5">
                  {roles.map((r) => {
                    const active = staffRoleIds.includes(r.id);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() =>
                          setStaffRoleIds((prev) =>
                            active ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                          )
                        }
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                          active
                            ? "bg-[#5865F2] text-white"
                            : "border border-[#ecedec] bg-white text-[#151717] hover:bg-zinc-100"
                        }`}
                      >
                        {active ? "✓ " : ""}@ {r.name}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <input
                  value={staffRoleIds.join(", ")}
                  onChange={(e) =>
                    setStaffRoleIds(
                      e.target.value
                        .split(",")
                        .map((x) => x.trim())
                        .filter(Boolean)
                    )
                  }
                  placeholder="Comma-separated Role IDs (or click Test & Load Channels / Roles)"
                  className={`${inp} w-full font-mono text-xs`}
                />
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">
                  Max Open Tickets Per Customer (0 = Unlimited)
                </span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={maxOpenPerUser}
                  onChange={(e) => setMaxOpenPerUser(Math.max(0, Number(e.target.value) || 0))}
                  className={`${inp} w-full`}
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6b7280]">Channel Name Format</span>
                <input
                  value={channelFormat}
                  onChange={(e) => setChannelFormat(e.target.value)}
                  className={`${inp} w-full font-mono text-xs`}
                />
              </label>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#151717]">
              <input
                type="checkbox"
                checked={autoDmTranscript}
                onChange={(e) => setAutoDmTranscript(e.target.checked)}
              />
              Automatically DM `.html` transcript to the customer when a ticket closes
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
