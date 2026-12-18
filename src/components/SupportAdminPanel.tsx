"use client";
import { useCallback, useEffect, useState } from "react";
import { Paperclip, Search, Send, X } from "lucide-react";
import {
  OWNER_DISPLAY_NAME,
  SUPPORT_CATEGORIES,
  SUPPORT_STATUS_LABELS,
  SUPPORT_STATUSES,
} from "@/lib/support";
import {
  readValidatedAttachments,
  TicketStatusBadge,
  VipAdminBadge,
  VipCrownLogo,
  type LocalAttachment,
} from "./SupportShared";

type AdminApiFn = (path: string, body?: unknown) => Promise<any>;

export default function SupportAdminPanel({
  api,
  adminRole,
  adminEmail,
}: {
  api: AdminApiFn;
  adminRole: string;
  adminEmail: string;
}) {
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<{ rows: any[]; counts?: Record<string, number> } | null>(null);
  const [detail, setDetail] = useState<{ ticket: any; messages: any[] } | null>(null);
  const [cat, setCat] = useState("");
  const [ticketStatus, setTicketStatus] = useState("open");
  const [reply, setReply] = useState("");
  const [replyStatus, setReplyStatus] = useState("waiting_customer");
  const [replyFiles, setReplyFiles] = useState<LocalAttachment[]>([]);
  const [fileErr, setFileErr] = useState("");
  const [flash, setFlash] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const adminDisplayName =
    adminRole === "owner" ? OWNER_DISPLAY_NAME : `${adminEmail.split("@")[0]} (${adminRole})`;

  const loadList = useCallback(async () => {
    const params = new URLSearchParams();
    if (statusFilter) params.set("status", statusFilter);
    if (search.trim()) params.set("q", search.trim());
    try {
      const res = await api(`support?${params.toString()}`);
      setData(res);
    } catch (e: unknown) {
      setFlash({ ok: false, msg: (e as Error).message });
    }
  }, [api, statusFilter, search]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const openTicket = useCallback(
    async (id: string) => {
      try {
        const d = await api(`support/detail?id=${encodeURIComponent(id)}`);
        setDetail(d);
        setCat(d.ticket.category ?? "Product Issue");
        setTicketStatus(d.ticket.status ?? "open");
      } catch (e: unknown) {
        setFlash({ ok: false, msg: (e as Error).message });
      }
    },
    [api]
  );

  async function saveTicketMeta(nextStatusOverride?: string) {
    if (!detail?.ticket) return;
    setBusy(true);
    setFlash(null);
    const nextStatus = nextStatusOverride ?? ticketStatus;
    try {
      await api("support/update", {
        id: detail.ticket.id,
        status: nextStatus,
        category: cat.trim() || detail.ticket.category || "Other",
      });
      setFlash({ ok: true, msg: `Ticket #${detail.ticket.ticket_code} updated & customer notified.` });
      await openTicket(detail.ticket.id);
      await loadList();
    } catch (e: unknown) {
      setFlash({ ok: false, msg: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function handleAttach(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setFileErr("");
    const { valid, errors } = await readValidatedAttachments(fileList, replyFiles.length);
    if (errors.length) setFileErr(errors[0]);
    if (valid.length) setReplyFiles((p) => [...p, ...valid]);
  }

  async function sendAdminReply(e: React.FormEvent) {
    e.preventDefault();
    if (!detail?.ticket || (!reply.trim() && replyFiles.length === 0)) return;
    setBusy(true);
    setFlash(null);
    try {
      await api("support/reply", {
        id: detail.ticket.id,
        body: reply.trim(),
        status: replyStatus,
        attachments: replyFiles.map((f) => ({ name: f.name, dataUrl: f.dataUrl })),
      });
      setReply("");
      setReplyFiles([]);
      setFlash({ ok: true, msg: `Reply sent to #${detail.ticket.ticket_code} and customer notified on site.` });
      await openTicket(detail.ticket.id);
      await loadList();
    } catch (e: unknown) {
      setFlash({ ok: false, msg: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const counts = data?.counts ?? { open: 0, in_progress: 0, waiting_customer: 0, resolved: 0, closed: 0 };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-white">Support Cases</h1>
        <div className="inline-flex items-center gap-2 rounded-full border border-yellow-400/45 bg-[#0b0c10] px-3.5 py-1.5 text-xs shadow-[0_0_16px_rgba(250,204,21,0.2)]">
          <VipCrownLogo className="h-4 w-4" />
          <span className="font-bold text-[#FDE047] [text-shadow:0_0_8px_rgba(250,204,21,0.75)]">
            {adminDisplayName}
          </span>
        </div>
      </div>

      {/* 5 Status Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {SUPPORT_STATUSES.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === st ? "" : st))}
            className={`rounded-[16px] border p-4 text-left transition ${
              statusFilter === st
                ? "border-yellow-400/60 bg-[#121318] text-white"
                : "border-white/10 bg-[#15171c] text-white hover:border-white/25"
            }`}
          >
            <p className="text-xs text-zinc-400">{SUPPORT_STATUS_LABELS[st]}</p>
            <p className="mt-1.5 text-2xl font-bold text-white">{counts[st] ?? 0}</p>
          </button>
        ))}
      </div>

      {flash && (
        <p
          role="status"
          className={`rounded-[12px] border px-4 py-2.5 text-sm ${
            flash.ok
              ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-200"
              : "border-red-400/35 bg-red-500/10 text-red-200"
          }`}
        >
          {flash.msg}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Ticket Queue */}
        <section className="space-y-3 rounded-[20px] border border-white/10 bg-[#111216] p-5 text-white shadow-xl lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Tickets</h2>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-[10px] border border-white/15 bg-[#08090c] px-3 py-1.5 text-xs text-white outline-none focus:border-yellow-400"
            >
              <option value="">All statuses</option>
              {SUPPORT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {SUPPORT_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search #TKT-..., customer, subject…"
              className="w-full rounded-[10px] border border-white/15 bg-[#08090c] py-2 pl-9 pr-3 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-yellow-400"
            />
          </div>

          <div className="max-h-[34rem] space-y-2 overflow-y-auto pr-1">
            {(data?.rows ?? []).length === 0 ? (
              <p className="rounded-xl border border-white/10 bg-[#08090c] p-5 text-center text-xs text-zinc-400">
                No tickets match your filter.
              </p>
            ) : (
              (data?.rows ?? []).map((t: any) => {
                const selected = detail?.ticket?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => openTicket(t.id)}
                    className={`w-full rounded-xl border p-3.5 text-left transition ${
                      selected
                        ? "border-yellow-400/50 bg-yellow-400/5"
                        : "border-white/10 bg-[#08090c] hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-zinc-400">#{t.ticket_code}</span>
                      <TicketStatusBadge status={t.status} />
                    </div>
                    <p className="mt-1 truncate text-sm font-semibold text-white">{t.subject}</p>
                    <p className="mt-1 text-xs text-zinc-400">
                      {t.username} · {t.category}
                      {t.product_name ? ` · ${t.product_name}` : ""}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Ticket Detail & VIP Reply */}
        <section className="space-y-4 rounded-[20px] border border-white/10 bg-[#111216] p-5 text-white shadow-xl lg:col-span-7">
          {!detail ? (
            <p className="text-sm text-zinc-400">Select a support ticket to view details and reply.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-zinc-400">
                      #{detail.ticket.ticket_code}
                    </span>
                    <TicketStatusBadge status={detail.ticket.status} />
                  </div>
                  <h3 className="mt-1 text-lg font-semibold text-white">{detail.ticket.subject}</h3>
                  <p className="text-xs text-zinc-400">
                    {detail.ticket.username} ({detail.ticket.email})
                    {detail.ticket.product_name ? ` · ${detail.ticket.product_name}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={ticketStatus}
                    onChange={(e) => setTicketStatus(e.target.value)}
                    className="rounded-[10px] border border-white/15 bg-[#08090c] px-2.5 py-2 text-white outline-none focus:border-yellow-400"
                    aria-label="Ticket Status"
                  >
                    {SUPPORT_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {SUPPORT_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={cat}
                    onChange={(e) => setCat(e.target.value)}
                    className="rounded-[10px] border border-white/15 bg-[#08090c] px-2.5 py-2 text-white outline-none focus:border-yellow-400"
                    aria-label="Ticket Category"
                  >
                    {!SUPPORT_CATEGORIES.includes(cat as any) && cat && <option value={cat}>{cat}</option>}
                    {SUPPORT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void saveTicketMeta()}
                    className="rounded-[10px] bg-white px-3 py-2 font-semibold text-black hover:brightness-95 disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
              </div>

              {/* Conversation */}
              <div className="max-h-80 space-y-2.5 overflow-y-auto rounded-2xl border border-white/10 bg-[#050507] p-3.5">
                {detail.messages.map((m: any) => {
                  const isAdm = m.sender_type === "admin";
                  const atts =
                    m.attachments && m.attachments.length > 0
                      ? m.attachments
                      : m.attachment_id
                        ? [{ id: m.attachment_id, filename: "attachment", mime_type: "image/png" }]
                        : [];

                  return (
                    <div key={m.id} className={`flex ${isAdm ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl border p-3 text-sm ${
                          isAdm
                            ? "border-yellow-400/30 bg-[#14130c] text-zinc-100"
                            : "border-white/10 bg-[#14171f] text-zinc-100"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          {isAdm ? (
                            <VipAdminBadge name={m.author_name || adminDisplayName} />
                          ) : (
                            <span className="font-semibold text-zinc-300">
                              {m.author_name || detail.ticket.username}
                            </span>
                          )}
                          <span className="text-zinc-500">· {new Date(m.created_at).toLocaleString()}</span>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap">{m.body}</p>
                        {atts.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {atts.map((a: any) =>
                              a.mime_type === "application/pdf" ? (
                                <a
                                  key={a.id}
                                  href={`/api/assets/${a.id}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded-lg border border-white/15 bg-black/40 px-2 py-1 text-xs text-yellow-300"
                                >
                                  📎 {a.filename || "attachment.pdf"}
                                </a>
                              ) : (
                                <a key={a.id} href={`/api/assets/${a.id}`} target="_blank" rel="noreferrer">
                                  <img
                                    src={`/api/assets/${a.id}`}
                                    alt={a.filename || "Attachment"}
                                    className="max-h-36 rounded-lg border border-white/15 object-cover"
                                  />
                                </a>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Admin Reply Box */}
              <form onSubmit={sendAdminReply} className="space-y-2.5">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder={`Reply as ${adminDisplayName}…`}
                    className="flex-1 rounded-[10px] border border-white/15 bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-yellow-400"
                  />
                  <select
                    value={replyStatus}
                    onChange={(e) => setReplyStatus(e.target.value)}
                    className="rounded-[10px] border border-white/15 bg-[#08090c] px-3 py-2.5 text-xs text-white outline-none focus:border-yellow-400"
                  >
                    {SUPPORT_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        Set: {SUPPORT_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-yellow-400 px-4 py-2.5 text-sm font-bold text-black hover:brightness-110 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    Reply
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 hover:text-white">
                    <Paperclip className="h-3.5 w-3.5" />
                    <span>Attach PNG/JPG/WEBP/PDF (max 2 MB)</span>
                    <input
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        void handleAttach(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {fileErr && <span className="text-red-400">{fileErr}</span>}
                </div>

                {replyFiles.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {replyFiles.map((f, i) => (
                      <div
                        key={`${f.name}-${i}`}
                        className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#050507] px-2.5 py-1 text-xs"
                      >
                        {f.mimeType.startsWith("image/") ? (
                          <img src={f.dataUrl} alt={f.name} className="h-7 w-7 rounded object-cover" />
                        ) : (
                          <span className="font-mono text-[10px] text-yellow-300">PDF</span>
                        )}
                        <span className="max-w-[120px] truncate text-white">{f.name}</span>
                        <button
                          type="button"
                          onClick={() => setReplyFiles((p) => p.filter((_, idx) => idx !== i))}
                          className="text-zinc-400 hover:text-red-400"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
