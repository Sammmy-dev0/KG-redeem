"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MessageSquarePlus, Send, Paperclip, Shield, Trash2 } from "lucide-react";

const card =
  "rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] shadow-xl shadow-black/30";
const inp =
  "w-full rounded-xl border border-white/10 bg-[var(--vault-bg)] px-4 py-3 text-sm text-[#F5F7F5] outline-none focus:border-[var(--vault-accent)] focus:ring-2 focus:ring-[var(--vault-accent)]/30";
const fmtDate = (d: string) => new Date(d).toLocaleDateString();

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
              <div className="mt-5 flex items-center gap-2 text-sm">
                <span
                  className={`rounded-full px-2.5 py-1 text-xs ${
                    p.in_stock ? "bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]" : "bg-red-500/15 text-red-300"
                  }`}
                >
                  {p.in_stock ? `In stock (${p.stock_count})` : "Out of stock"}
                </span>
                {p.price_cents != null && (
                  <span className="font-medium text-white">
                    {new Intl.NumberFormat(undefined, {
                      style: "currency",
                      currency: p.currency || "USD",
                    }).format(p.price_cents / 100)}
                  </span>
                )}
                {p.in_stock ? (
                  <Link
                    href="/dashboard/redeem"
                    className="ml-auto rounded-xl bg-[var(--vault-accent)] px-4 py-2 text-xs font-semibold text-[#071B10] transition hover:brightness-110"
                  >
                    Redeem Key
                  </Link>
                ) : (
                  <span className="ml-auto rounded-xl border border-white/10 px-4 py-2 text-xs text-[#A5B5A9]">
                    Unavailable
                  </span>
                )}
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
      <h1 className="text-3xl font-semibold">Order History</h1>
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
                  <td className="p-3">{new Date(o.created_at).toLocaleString()}</td>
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

  const loadSessions = useCallback(() => {
    fetch("/api/account", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setSessions(d.sessions ?? []))
      .catch(() => {});
  }, []);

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
    <main className="mx-auto max-w-2xl space-y-6 px-4 pb-20 sm:px-6">
      <h1 className="text-3xl font-semibold">Account Settings</h1>
      <div className={`${card} p-5 text-sm`}>
        <p>
          <span className="text-[#A5B5A9]">Username: </span>
          <strong className="text-white">{username}</strong>
        </p>
        <p className="mt-1">
          <span className="text-[#A5B5A9]">Email: </span>
          <strong className="text-white">{email}</strong>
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

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          postAction({ action: "change-password", proof: f.proof, newPassword: f.newPassword }, e.currentTarget);
        }}
        className={`${card} space-y-3 p-6`}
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
        <button className="rounded-xl bg-[var(--vault-accent)] px-5 py-2.5 text-sm font-semibold text-[#071B10] transition hover:brightness-110">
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
        className={`${card} space-y-3 p-6`}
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
        <button className="rounded-xl border border-white/15 px-5 py-2.5 text-sm transition hover:bg-white/5">
          Generate new 24-char code
        </button>
        <p className="text-xs text-[#A5B5A9]">Your previous recovery code will be invalidated immediately.</p>
      </form>

      <div className={`${card} space-y-3 p-6`}>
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
            <div key={s.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate font-medium text-white">
                  {s.user_agent || "Browser Session"}{" "}
                  {s.current && <span className="ml-1 text-[var(--vault-accent)]">(Current)</span>}
                </p>
                <p className="text-[#A5B5A9]">
                  IP: {s.ip || "local"} · Started {new Date(s.created_at).toLocaleString()}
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
    </main>
  );
}

export function SupportCenter() {
  const [tickets, setTickets] = useState<any[] | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [thread, setThread] = useState<{ ticket: any; messages: any[] } | null>(null);
  const [productId, setProductId] = useState("");
  const [category, setCategory] = useState("Product Issue");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [replyShot, setReplyShot] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ ok: boolean; msg: string } | null>(null);

  const loadTickets = useCallback(() => {
    fetch("/api/support", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setTickets(d.tickets ?? []));
  }, []);

  useEffect(() => {
    loadTickets();
    fetch("/api/products")
      .then((r) => r.json())
      .then((d) => setProducts(d.products ?? []));
  }, [loadTickets]);

  const loadThread = useCallback(async (id: string) => {
    setActiveId(id);
    const r = await fetch(`/api/support/${id}`, { cache: "no-store" });
    if (r.ok) setThread(await r.json());
  }, []);

  function readFileAsDataUrl(file: File, cb: (url: string) => void) {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" && cb(reader.result);
    reader.readAsDataURL(file);
  }

  async function createTicket(e: React.FormEvent) {
    e.preventDefault();
    setFlash(null);
    const r = await fetch("/api/support", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId, category, subject, body, screenshotDataUrl: screenshot }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setFlash({ ok: false, msg: d.error ?? "Failed to create ticket" });
      return;
    }
    setSubject("");
    setBody("");
    setScreenshot(null);
    setFlash({ ok: true, msg: "Support ticket submitted." });
    loadTickets();
    loadThread(d.id);
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || !reply.trim()) return;
    const r = await fetch(`/api/support/${activeId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: reply, screenshotDataUrl: replyShot }),
    });
    if (r.ok) {
      setReply("");
      setReplyShot(null);
      loadThread(activeId);
      loadTickets();
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 pb-20 sm:px-6">
      <h1 className="text-3xl font-semibold">Support Center</h1>

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={createTicket} className={`${card} space-y-3 p-6`}>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <MessageSquarePlus className="h-5 w-5 text-[var(--vault-accent)]" /> Open New Ticket
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className={inp}>
              <option value="">General / No specific product</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={inp}>
              <option>Product Issue</option>
              <option>Key Redemption</option>
              <option>Account Replacement</option>
              <option>Billing / Other</option>
            </select>
          </div>
          <input
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            className={inp}
          />
          <textarea
            required
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Describe your issue in detail…"
            className={inp}
          />
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#A5B5A9]">
            <Paperclip className="h-4 w-4 text-[var(--vault-accent)]" />
            <span>{screenshot ? "Screenshot attached (click to change)" : "Attach screenshot (PNG/JPEG/WebP, max 2 MB)"}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) readFileAsDataUrl(file, setScreenshot);
              }}
            />
          </label>
          {flash && (
            <p className={`rounded-xl px-3 py-2 text-sm ${flash.ok ? "bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]" : "bg-red-500/15 text-red-300"}`}>
              {flash.msg}
            </p>
          )}
          <button className="rounded-xl bg-[var(--vault-accent)] px-5 py-2.5 text-sm font-semibold text-[#071B10] transition hover:brightness-110">
            Submit Ticket
          </button>
        </form>

        <div className={`${card} space-y-3 p-6`}>
          <h2 className="text-lg font-semibold">Your Tickets</h2>
          {tickets === null ? (
            <div className="h-32 animate-pulse rounded-2xl bg-[var(--vault-bg)]" />
          ) : tickets.length === 0 ? (
            <p className="text-sm text-[#A5B5A9]">No support tickets yet.</p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {tickets.map((t) => (
                <button
                  key={t.id}
                  onClick={() => loadThread(t.id)}
                  className={`w-full rounded-2xl border p-3.5 text-left transition ${
                    activeId === t.id
                      ? "border-[var(--vault-accent)] bg-[var(--vault-bg)]"
                      : "border-white/10 bg-[var(--vault-bg)]/60 hover:border-white/25"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-white">{t.subject}</span>
                    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs capitalize text-[var(--vault-accent)]">
                      {t.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#A5B5A9]">
                    {t.category} {t.product_name ? `· ${t.product_name}` : ""} · {fmtDate(t.updated_at)}
                  </p>
                </button>
              ))}
            </div>
          )}

          {thread && (
            <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
              <div className="flex items-center justify-between">
                <h3 className="font-medium text-white">{thread.ticket.subject}</h3>
                <span className="text-xs capitalize text-[var(--vault-accent)]">{thread.ticket.status}</span>
              </div>
              <div className="max-h-56 space-y-2.5 overflow-y-auto rounded-2xl bg-[var(--vault-bg)] p-3">
                {thread.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl p-3 text-sm ${
                      m.sender_type === "admin" ? "bg-[var(--vault-card)] text-white" : "bg-white/5 text-[#F5F7F5]"
                    }`}
                  >
                    <p className="text-[11px] font-semibold uppercase text-[var(--vault-accent)]">
                      {m.sender_type === "admin" ? "Support Team" : "You"} · {new Date(m.created_at).toLocaleString()}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">{m.body}</p>
                    {m.attachment_id && (
                      <a href={`/api/assets/${m.attachment_id}`} target="_blank" rel="noreferrer" className="mt-2 inline-block">
                        <img
                          src={`/api/assets/${m.attachment_id}`}
                          alt="Ticket attachment"
                          className="max-h-36 rounded-lg border border-white/10"
                        />
                      </a>
                    )}
                  </div>
                ))}
              </div>
              <form onSubmit={sendReply} className="space-y-2">
                <div className="flex gap-2">
                  <input
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder="Write a reply…"
                    className={inp}
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vault-accent)] px-4 py-2 text-sm font-semibold text-[#071B10]"
                  >
                    <Send className="h-4 w-4" /> Send
                  </button>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#A5B5A9]">
                  <Paperclip className="h-3.5 w-3.5" />
                  <span>{replyShot ? "Screenshot ready" : "Attach screenshot"}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) readFileAsDataUrl(f, setReplyShot);
                    }}
                  />
                </label>
              </form>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
