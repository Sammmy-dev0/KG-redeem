"use client";
import { useCallback, useEffect, useState } from "react";
import { Paperclip, Plus, Send, UploadCloud, X } from "lucide-react";
import { CLOSED_TICKET_MESSAGE, SUPPORT_CATEGORIES } from "@/lib/support";
import { formatCustomerTimestamp } from "@/lib/timeDisplay";
import {
  readValidatedAttachments,
  TicketStatusBadge,
  VipAdminBadge,
  type LocalAttachment,
} from "./SupportShared";

type TicketRow = {
  id: string;
  ticket_code: string;
  subject: string;
  category: string | null;
  status: string;
  product_name: string | null;
  created_at: string;
  updated_at: string;
};

type MessageAttachment = {
  id: string;
  filename: string | null;
  mime_type: string;
};

type ThreadMessage = {
  id: string;
  sender_type: "customer" | "admin";
  author_name?: string;
  body: string;
  attachment_id: string | null;
  attachments?: MessageAttachment[];
  created_at: string;
};

const fmtDateTime = (iso: string) => formatCustomerTimestamp(iso).display;

export default function SupportCenter() {
  const [tickets, setTickets] = useState<TicketRow[] | null>(null);
  const [products, setProducts] = useState<Array<{ id: string; name: string }>>([]);
  const [activeId, setActiveId] = useState("");
  const [thread, setThread] = useState<{ ticket: TicketRow; messages: ThreadMessage[] } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  // Create Ticket state
  const [productId, setProductId] = useState("");
  const [category, setCategory] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [pendingFiles, setPendingFiles] = useState<LocalAttachment[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [fileError, setFileError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ category?: string; subject?: string; body?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [flash, setFlash] = useState<{ ok: boolean; msg: string } | null>(null);

  // Reply state
  const [reply, setReply] = useState("");
  const [replyFiles, setReplyFiles] = useState<LocalAttachment[]>([]);
  const [replyFileErr, setReplyFileErr] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyErr, setReplyErr] = useState("");

  const loadTickets = useCallback(() => {
    fetch("/api/support", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const list: TicketRow[] = d.tickets ?? [];
        setTickets(list);
        return list;
      })
      .catch(() => setTickets([]));
  }, []);

  const loadThread = useCallback(async (id: string) => {
    setActiveId(id);
    setReplyErr("");
    const r = await fetch(`/api/support/${id}`, { cache: "no-store" });
    if (r.ok) setThread(await r.json());
  }, []);

  useEffect(() => {
    loadTickets();
    fetch("/api/products")
      .then((r) => r.json())
      .then((d) => setProducts(d.products ?? []))
      .catch(() => {});
  }, [loadTickets]);

  async function handleCreateFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setFileError("");
    const { valid, errors } = await readValidatedAttachments(fileList, pendingFiles.length);
    if (errors.length) setFileError(errors[0]);
    if (valid.length) setPendingFiles((prev) => [...prev, ...valid]);
  }

  async function handleReplyFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setReplyFileErr("");
    const { valid, errors } = await readValidatedAttachments(fileList, replyFiles.length);
    if (errors.length) setReplyFileErr(errors[0]);
    if (valid.length) setReplyFiles((prev) => [...prev, ...valid]);
  }

  async function createTicket(e: React.FormEvent) {
    e.preventDefault();
    setFlash(null);
    const errs: { category?: string; subject?: string; body?: string } = {};
    if (!category) errs.category = "Please select an issue category.";
    if (subject.trim().length < 3) errs.subject = "Subject must be at least 3 characters.";
    if (body.trim().length < 10) errs.body = "Description must be at least 10 characters.";
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const r = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          category,
          subject: subject.trim(),
          body: body.trim(),
          attachments: pendingFiles.map((f) => ({ name: f.name, dataUrl: f.dataUrl })),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setFlash({ ok: false, msg: d.error ?? "Failed to create support ticket." });
        return;
      }
      setProductId("");
      setCategory("");
      setSubject("");
      setBody("");
      setPendingFiles([]);
      setFieldErrors({});
      setShowCreate(false);
      setFlash({
        ok: true,
        msg: `Support ticket #${d.ticketCode ?? d.id} created! Our team will respond shortly.`,
      });
      loadTickets();
      if (d.id) loadThread(d.id);
    } finally {
      setSubmitting(false);
    }
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || (!reply.trim() && replyFiles.length === 0)) return;
    setReplyBusy(true);
    setReplyErr("");
    try {
      const r = await fetch(`/api/support/${activeId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: reply.trim(),
          attachments: replyFiles.map((f) => ({ name: f.name, dataUrl: f.dataUrl })),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setReplyErr(d.error ?? "Failed to send reply");
        await loadThread(activeId);
        loadTickets();
        return;
      }
      setReply("");
      setReplyFiles([]);
      await loadThread(activeId);
      loadTickets();
    } finally {
      setReplyBusy(false);
    }
  }

  const displayedTickets = tickets ? (showAll ? tickets : tickets.slice(0, 4)) : [];
  const isClosed = thread?.ticket.status === "closed";

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 pb-20 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold text-white">Support Center</h1>
          <p className="mt-1 text-sm text-[#A5B5A9]">
            Submit support tickets, upload screenshots or PDFs, and track responses.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--vault-accent)] px-4 py-2.5 text-sm font-semibold text-[#071B10] transition hover:brightness-110"
        >
          <Plus className="h-4 w-4" />
          {showCreate ? "Hide Ticket Form" : "New Support Ticket"}
        </button>
      </div>

      {flash && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-sm ${
            flash.ok
              ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-200"
              : "border-red-400/35 bg-red-500/10 text-red-200"
          }`}
        >
          {flash.msg}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={createTicket}
          noValidate
          className="space-y-4 rounded-3xl border border-white/10 bg-[#08090c] p-5 shadow-2xl sm:p-6"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h2 className="text-lg font-semibold text-white">Create New Support Ticket</h2>
              <p className="text-xs text-[#A5B5A9]">
                Fields marked with <span className="text-red-400">*</span> are required.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-[#A5B5A9] hover:text-white"
            >
              Cancel
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="mb-1.5 block font-medium text-[#d4e2d7]">Product (optional)</span>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#050507] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[var(--vault-accent)]"
              >
                <option value="">General / No specific product</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs">
              <span className="mb-1.5 block font-medium text-[#d4e2d7]">
                Issue Category <span className="text-red-400">*</span>
              </span>
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setFieldErrors((p) => ({ ...p, category: undefined }));
                }}
                className="w-full rounded-xl border border-white/15 bg-[#050507] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[var(--vault-accent)]"
              >
                <option value="">Select category…</option>
                {SUPPORT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {fieldErrors.category && <span className="mt-1 block text-xs text-red-400">{fieldErrors.category}</span>}
            </label>
          </div>

          <label className="block text-xs">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-medium text-[#d4e2d7]">
                Subject <span className="text-red-400">*</span>
              </span>
              <span className="font-mono text-[#A5B5A9]">{subject.length} / 160</span>
            </div>
            <input
              maxLength={160}
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                setFieldErrors((p) => ({ ...p, subject: undefined }));
              }}
              placeholder="Short summary of your issue"
              className="w-full rounded-xl border border-white/15 bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-[#A5B5A9]/50 outline-none focus:border-[var(--vault-accent)]"
            />
            {fieldErrors.subject && <span className="mt-1 block text-xs text-red-400">{fieldErrors.subject}</span>}
          </label>

          <label className="block text-xs">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-medium text-[#d4e2d7]">
                Detailed Description <span className="text-red-400">*</span>
              </span>
              <span className="font-mono text-[#A5B5A9]">{body.length} / 4000</span>
            </div>
            <textarea
              rows={4}
              maxLength={4000}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                setFieldErrors((p) => ({ ...p, body: undefined }));
              }}
              placeholder="Describe your issue in detail…"
              className="w-full rounded-xl border border-white/15 bg-[#050507] p-3.5 text-sm text-white placeholder:text-[#A5B5A9]/50 outline-none focus:border-[var(--vault-accent)]"
            />
            {fieldErrors.body && <span className="mt-1 block text-xs text-red-400">{fieldErrors.body}</span>}
          </label>

          {/* Drag-and-drop file upload + live previews */}
          <div className="space-y-2 text-xs">
            <span className="block font-medium text-[#d4e2d7]">
              Attachments (PNG, JPG, JPEG, WEBP, PDF · Max 2 MB per file)
            </span>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                void handleCreateFiles(e.dataTransfer.files);
              }}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition ${
                dragActive
                  ? "border-[var(--vault-accent)] bg-[var(--vault-accent)]/10"
                  : "border-white/15 bg-[#050507] hover:border-[var(--vault-accent)]/50"
              }`}
            >
              <UploadCloud className="mb-1.5 h-6 w-6 text-[var(--vault-accent)]" />
              <p className="text-zinc-300">
                Drag &amp; drop screenshots here, or{" "}
                <label className="cursor-pointer font-semibold text-[var(--vault-accent)] underline">
                  browse files
                  <input
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      void handleCreateFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              </p>
            </div>

            {fileError && <p className="rounded-xl bg-red-500/15 px-3 py-2 text-red-300">{fileError}</p>}

            {pendingFiles.length > 0 && (
              <div className="flex flex-wrap gap-2.5">
                {pendingFiles.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#050507] px-2.5 py-1.5"
                  >
                    {f.mimeType.startsWith("image/") ? (
                      <img src={f.dataUrl} alt={f.name} className="h-8 w-8 rounded object-cover" />
                    ) : (
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-[var(--vault-accent)]">
                        PDF
                      </span>
                    )}
                    <span className="max-w-[140px] truncate text-white">{f.name}</span>
                    <span className="text-[#A5B5A9]">{f.sizeLabel}</span>
                    <button
                      type="button"
                      onClick={() => setPendingFiles((p) => p.filter((_, i) => i !== idx))}
                      className="text-[#A5B5A9] hover:text-red-400"
                      aria-label={`Remove ${f.name}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[var(--vault-accent)] px-5 py-2.5 text-sm font-semibold text-[#071B10] transition hover:brightness-110 disabled:opacity-50"
            >
              {submitting ? "Submitting…" : "Submit Ticket"}
            </button>
          </div>
        </form>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* My Support Tickets — matching clean dark stacked card design */}
        <section className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">My Support Tickets</h2>
            {tickets && tickets.length > 4 && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="text-xs font-medium text-[#A5B5A9] transition hover:text-white"
              >
                {showAll ? "Show Recent ↑" : "View All →"}
              </button>
            )}
          </div>

          {tickets === null ? (
            <div className="space-y-2.5">
              <div className="h-20 animate-pulse rounded-xl bg-white/5" />
              <div className="h-20 animate-pulse rounded-xl bg-white/5" />
            </div>
          ) : tickets.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#08080b] p-8 text-center space-y-3">
              <p className="text-sm text-[#A5B5A9]">No support tickets yet.</p>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="rounded-xl bg-[var(--vault-accent)] px-4 py-2 text-xs font-semibold text-[#071B10]"
              >
                Create New Ticket
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedTickets.map((t) => {
                const selected = activeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => loadThread(t.id)}
                    className={`w-full rounded-xl border bg-[#08080b] px-4 py-3.5 text-left transition hover:border-white/25 hover:bg-[#0c0c11] ${
                      selected ? "border-white/35 ring-1 ring-white/25" : "border-white/10"
                    }`}
                  >
                    <p className="truncate text-[15px] font-semibold text-white">{t.subject}</p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-zinc-400">#{t.ticket_code}</span>
                      <TicketStatusBadge status={t.status} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Ticket Conversation Panel */}
        <section className="rounded-2xl border border-white/10 bg-[#08090c] p-5 lg:col-span-7">
          {!thread ? (
            <p className="text-sm text-[#A5B5A9]">Select a support ticket to view conversation details and replies.</p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-zinc-400">
                      #{thread.ticket.ticket_code}
                    </span>
                    <TicketStatusBadge status={thread.ticket.status} />
                  </div>
                  <h3 className="mt-1.5 text-lg font-semibold text-white">{thread.ticket.subject}</h3>
                  <p className="mt-0.5 text-xs text-[#A5B5A9]" title={formatCustomerTimestamp(thread.ticket.updated_at).localFull}>
                    {thread.ticket.category}
                    {thread.ticket.product_name ? ` · ${thread.ticket.product_name}` : ""} · Updated{" "}
                    {fmtDateTime(thread.ticket.updated_at)}
                  </p>
                </div>
              </div>

              <div className="max-h-80 space-y-3 overflow-y-auto rounded-2xl border border-white/10 bg-[#050507] p-3.5">
                {thread.messages.map((m) => {
                  const isAdm = m.sender_type === "admin";
                  const atts =
                    m.attachments && m.attachments.length > 0
                      ? m.attachments
                      : m.attachment_id
                        ? [{ id: m.attachment_id, filename: "attachment", mime_type: "image/png" }]
                        : [];

                  return (
                    <div key={m.id} className={`flex ${isAdm ? "justify-start" : "justify-end"}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl border p-3.5 text-sm ${
                          isAdm
                            ? "border-yellow-400/25 bg-[#12110c] text-zinc-100"
                            : "border-white/10 bg-[#14171f] text-zinc-100"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          {isAdm ? (
                            <VipAdminBadge name={m.author_name || "SAM (Owner)"} />
                          ) : (
                            <span className="font-semibold text-zinc-300">You</span>
                          )}
                          <span className="text-zinc-500" title={formatCustomerTimestamp(m.created_at).localFull}>
                            · {fmtDateTime(m.created_at)}
                          </span>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap leading-relaxed">{m.body}</p>
                        {atts.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {atts.map((a) =>
                              a.mime_type === "application/pdf" ? (
                                <a
                                  key={a.id}
                                  href={`/api/assets/${a.id}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1 text-xs text-[var(--vault-accent)] hover:border-white/30"
                                >
                                  📎 {a.filename || "attachment.pdf"}
                                </a>
                              ) : (
                                <a key={a.id} href={`/api/assets/${a.id}`} target="_blank" rel="noreferrer">
                                  <img
                                    src={`/api/assets/${a.id}`}
                                    alt={a.filename || "Ticket attachment"}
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

              {isClosed ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-400/30 bg-red-500/10 p-3.5 text-xs text-red-200">
                  <span>{CLOSED_TICKET_MESSAGE}</span>
                  <button
                    type="button"
                    onClick={() => setShowCreate(true)}
                    className="shrink-0 rounded-lg bg-[var(--vault-accent)] px-3 py-1.5 font-semibold text-[#071B10]"
                  >
                    Create New Ticket
                  </button>
                </div>
              ) : (
                <form onSubmit={sendReply} className="space-y-2.5">
                  <div className="flex gap-2">
                    <input
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      placeholder="Write a reply…"
                      className="flex-1 rounded-xl border border-white/15 bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-[#A5B5A9]/50 outline-none focus:border-[var(--vault-accent)]"
                    />
                    <button
                      type="submit"
                      disabled={replyBusy}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vault-accent)] px-4 py-2.5 text-sm font-semibold text-[#071B10] transition hover:brightness-110 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      {replyBusy ? "Sending…" : "Send"}
                    </button>
                  </div>

                  {replyErr && <p className="text-xs text-red-400">{replyErr}</p>}

                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#A5B5A9]">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 hover:text-white">
                      <Paperclip className="h-3.5 w-3.5" />
                      <span>Attach PNG/JPG/WEBP/PDF (max 2 MB)</span>
                      <input
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,image/webp,application/pdf"
                        className="hidden"
                        onChange={(e) => {
                          void handleReplyFiles(e.target.files);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {replyFileErr && <span className="text-red-400">{replyFileErr}</span>}
                  </div>

                  {replyFiles.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {replyFiles.map((f, idx) => (
                        <div
                          key={`${f.name}-${idx}`}
                          className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#050507] px-2.5 py-1 text-xs"
                        >
                          {f.mimeType.startsWith("image/") ? (
                            <img src={f.dataUrl} alt={f.name} className="h-7 w-7 rounded object-cover" />
                          ) : (
                            <span className="font-mono text-[10px] text-[var(--vault-accent)]">PDF</span>
                          )}
                          <span className="max-w-[120px] truncate text-white">{f.name}</span>
                          <button
                            type="button"
                            onClick={() => setReplyFiles((p) => p.filter((_, i) => i !== idx))}
                            className="text-zinc-400 hover:text-red-400"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </form>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
