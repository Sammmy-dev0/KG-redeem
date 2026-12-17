"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

const card = "rounded-3xl border border-white/10 bg-gradient-to-br from-[#153522] to-[#102719] shadow-xl shadow-black/30";
const inp = "w-full rounded-xl border border-white/10 bg-[#071B10] px-4 py-3 outline-none focus:border-[#65D99A] focus:ring-2 focus:ring-[#65D99A]/30";
const date = (d: string) => new Date(d).toLocaleDateString();

export function Marketplace() {
  const [items, setItems] = useState<any[] | null>(null);
  const [cat, setCat] = useState("");
  useEffect(() => { fetch("/api/products").then(r => r.json()).then(d => setItems(d.products)); }, []);
  const cats = [...new Set((items ?? []).map(p => p.category).filter(Boolean))] as string[];
  const shown = (items ?? []).filter(p => !cat || p.category === cat);
  return (
    <main className="mx-auto max-w-5xl px-4 pb-20">
      <h1 className="mb-5 text-3xl font-semibold">Marketplace</h1>
      {cats.length > 0 && <div className="mb-5 flex flex-wrap gap-2">
        {["", ...cats].map(c => <button key={c} onClick={() => setCat(c)} className={`rounded-full px-4 py-1.5 text-sm transition ${cat === c ? "bg-[#65D99A] text-[#071B10]" : "border border-white/15 text-[#A5B5A9] hover:text-white"}`}>{c || "All"}</button>)}</div>}
      {items === null ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map(i => <div key={i} className="h-52 animate-pulse rounded-3xl bg-[#153522]/60" />)}</div>
        : !shown.length ? <p className={`${card} p-8 text-center text-[#A5B5A9]`}>No products listed yet.</p>
        : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{shown.map(p => (
          <div key={p.id} className={`${card} flex flex-col p-5`}>
            <div className="flex items-center gap-3">
              {p.logo_url ? <img src={p.logo_url} alt="" className="h-12 w-12 rounded-xl object-cover" /> : <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#65D99A]/15 text-xl font-semibold text-[#65D99A]">{p.name[0]}</div>}
              <div className="min-w-0"><p className="truncate font-medium">{p.name}</p><p className="text-xs text-[#A5B5A9]">{p.category}</p></div>
            </div>
            <p className="mt-3 flex-1 text-sm text-[#A5B5A9]">{p.description}</p>
            <div className="mt-4 flex items-center gap-2 text-sm">
              <span className={`rounded-full px-2.5 py-1 text-xs ${p.in_stock ? "bg-[#65D99A]/15 text-[#65D99A]" : "bg-red-500/10 text-red-300"}`}>{p.in_stock ? "In stock" : "Out of stock"}</span>
              {p.price_cents != null && <span className="text-[#A5B5A9]">{new Intl.NumberFormat(undefined, { style: "currency", currency: p.currency || "USD" }).format(p.price_cents / 100)}</span>}
              {p.in_stock ? <Link href="/dashboard" className="ml-auto rounded-lg bg-[#65D99A] px-4 py-2 font-medium text-[#071B10] transition hover:brightness-110">Redeem key</Link>
                : <span className="ml-auto rounded-lg border border-white/10 px-4 py-2 text-[#A5B5A9]">Unavailable</span>}
            </div>
          </div>))}</div>}
    </main>
  );
}

export function Orders() {
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => { fetch("/api/orders", { cache: "no-store" }).then(r => r.json()).then(d => setRows(d.orders)); }, []);
  return (
    <main className="mx-auto max-w-5xl px-4 pb-20">
      <h1 className="mb-5 text-3xl font-semibold">Order history</h1>
      {rows === null ? <div className="h-32 animate-pulse rounded-3xl bg-[#153522]/60" />
        : !rows.length ? <p className={`${card} p-8 text-center text-[#A5B5A9]`}>No orders yet. Redeem a key and it shows up here.</p>
        : <div className={`${card} overflow-x-auto p-2`}><table className="w-full text-left text-sm">
          <thead className="text-[#A5B5A9]"><tr><th className="p-3">Date</th><th>Product</th><th>Key</th><th>Status</th><th>Replacements</th></tr></thead>
          <tbody>{rows.map(o => <tr key={o.id} className="border-t border-white/5"><td className="p-3">{date(o.created_at)}</td><td>{o.name}</td>
            <td className="font-mono text-xs">••••-{o.key_tail}</td><td className="capitalize">{o.delivery_status}</td><td>{o.replacements}</td></tr>)}</tbody></table></div>}
    </main>
  );
}

export function Settings({ username, email, reset }: { username: string; email: string; reset: boolean }) {
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [code, setCode] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>, build: (f: Record<string, string>) => object) {
    e.preventDefault();
    const form = e.currentTarget; setMsg(null); setCode("");
    const r = await fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(build(Object.fromEntries(new FormData(form)) as Record<string, string>)) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg({ ok: false, t: d.error ?? "Something went wrong. Try again." });
    form.reset(); setMsg({ ok: true, t: "Saved." }); if (d.recoveryCode) setCode(d.recoveryCode);
  }
  return (
    <main className="mx-auto max-w-xl space-y-6 px-4 pb-20">
      <h1 className="text-3xl font-semibold">Account settings</h1>
      <div className={`${card} p-5 text-sm`}><p><span className="text-[#A5B5A9]">Username </span>{username}</p><p className="mt-1"><span className="text-[#A5B5A9]">Email </span>{email}</p></div>
      {reset && <p className="rounded-xl bg-[#65D99A]/15 px-4 py-3 text-sm text-[#65D99A]">You logged in with your recovery code. Set a new password below. Enter the recovery code again to confirm it's you.</p>}
      {msg && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-[#65D99A]/15 text-[#65D99A]" : "bg-red-500/10 text-red-300"}`}>{msg.t}</p>}
      {code && <div className={`${card} space-y-2 p-5`}><p className="text-sm text-[#A5B5A9]">Your new recovery code. It is shown only once. Save it now.</p>
        <p className="select-all break-all rounded-xl border border-[#65D99A]/40 bg-[#071B10] p-4 text-center font-mono text-lg tracking-wider">{code}</p></div>}
      <form onSubmit={e => submit(e, f => ({ action: "change-password", proof: f.proof, newPassword: f.newPassword }))} className={`${card} space-y-3 p-5`}>
        <h2 className="font-medium">Change password</h2>
        <input name="proof" type="password" required autoComplete="current-password" placeholder={reset ? "Recovery code" : "Current password or recovery code"} className={inp} />
        <input name="newPassword" type="password" required minLength={10} autoComplete="new-password" placeholder="New password (10+ characters)" className={inp} />
        <button className="rounded-xl bg-[#65D99A] px-5 py-3 font-medium text-[#071B10] transition hover:brightness-110">Save password</button>
        <p className="text-xs text-[#A5B5A9]">You will be signed out of all other devices.</p>
      </form>
      <form onSubmit={e => submit(e, f => ({ action: "regenerate-recovery", password: f.password }))} className={`${card} space-y-3 p-5`}>
        <h2 className="font-medium">Get a new recovery code</h2>
        <input name="password" type="password" required autoComplete="current-password" placeholder="Current password" className={inp} />
        <button className="rounded-xl border border-white/15 px-5 py-3 transition hover:bg-white/5">Generate new code</button>
        <p className="text-xs text-[#A5B5A9]">Your old recovery code stops working immediately.</p>
      </form>
    </main>
  );
}
