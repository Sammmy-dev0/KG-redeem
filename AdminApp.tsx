"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BRAND } from "@/lib/brand";

async function api(path: string, body?: unknown) {
  const r = await fetch(`/api/admin/${path}`, body === undefined ? { cache: "no-store" }
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? "Request failed");
  return d;
}
function useApi(path: string) {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => api(path).then(d => { setData(d); setErr(""); }).catch(e => setErr(e.message)), [path]);
  useEffect(() => { load(); }, [load]);
  return { data, err, load };
}
function useFlash() {
  const [m, setM] = useState<{ ok: boolean; t: string } | null>(null);
  const run = async (fn: () => Promise<string | void>) => { try { setM({ ok: true, t: (await fn()) || "Done" }); } catch (e: any) { setM({ ok: false, t: e.message }); } };
  const el = m && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${m.ok ? "bg-[#65D99A]/15 text-[#65D99A]" : "bg-red-500/10 text-red-300"}`}>{m.t}</p>;
  return { run, el };
}
const card = "rounded-2xl border border-white/10 bg-[#153522]/70 p-5";
const inp = "rounded-lg border border-white/10 bg-[#071B10] px-3 py-2 text-sm outline-none focus:border-[#65D99A]";
const btn = "rounded-lg bg-[#65D99A] px-4 py-2 text-sm font-medium text-[#071B10] hover:brightness-110 disabled:opacity-50";
const ghost = "rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5 disabled:opacity-50";
const day = (d?: string | null) => (d ? new Date(d).toLocaleDateString() : "—");
const toggleIn = (a: string[], id: string) => (a.includes(id) ? a.filter(x => x !== id) : [...a, id]);

function ProductSelect({ prods, value, onChange, all }: { prods: any[]; value: string; onChange: (v: string) => void; all?: boolean }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} className={inp} aria-label="Product">
      {all && <option value="">All products</option>}
      {prods.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  );
}

function Overview() {
  const { data: s, err } = useApi("stats");
  if (err) return <p className="text-red-300">{err}</p>;
  if (!s) return <div className="h-40 animate-pulse rounded-2xl bg-[#153522]/60" />;
  const tiles: [string, number][] = [["Customers", s.customers], ["Keys generated", s.keys_total], ["Keys available", s.keys_available], ["Keys redeemed", s.keys_redeemed],
    ["Keys expired", s.keys_expired], ["Stock total", s.stock_total], ["Stock available", s.stock_available], ["Delivered", s.delivered], ["Redeemed today", s.redeemed_today]];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {tiles.map(([l, v]) => <div key={l} className={card}><p className="text-3xl font-semibold text-[#65D99A]">{v}</p><p className="text-sm text-[#A5B5A9]">{l}</p></div>)}
      </div>
      <div className={card}>
        <h3 className="mb-3 font-medium">Recent activity</h3>
        {s.recent.length === 0 ? <p className="text-sm text-[#A5B5A9]">No redemptions yet.</p> : s.recent.map((r: any, i: number) => (
          <p key={i} className="border-t border-white/5 py-2 text-sm"><b>{r.username}</b> redeemed {r.product} <span className="text-[#A5B5A9]">on {day(r.created_at)}</span></p>))}
      </div>
    </div>
  );
}

const blank = { name: "", description: "", category: "", logo_url: "", price: "", visible: true, available: true, transferable: false, daily_replacement_limit: 7 };
function Products() {
  const { data, err, load } = useApi("products");
  const [f, setF] = useState<any>(blank);
  const [editId, setEditId] = useState("");
  const { run, el } = useFlash();
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const payload = () => { const { price, ...rest } = f; return { ...rest, price_cents: price === "" ? null : Math.round(Number(price) * 100) }; };
  const save = () => run(async () => {
    await api(editId ? "products/update" : "products", editId ? { id: editId, ...payload() } : payload());
    setF(blank); setEditId(""); load(); return editId ? "Product updated" : "Product added";
  });
  const patch = (id: string, p: object) => run(async () => { await api("products/update", { id, ...p }); load(); });
  const edit = (p: any) => { setEditId(p.id); setF({ ...blank, ...p, description: p.description ?? "", category: p.category ?? "", logo_url: p.logo_url ?? "", price: p.price_cents == null ? "" : p.price_cents / 100 }); };
  return (
    <div className="space-y-6">
      <div className={`${card} space-y-3`}>
        <h3 className="font-medium">{editId ? "Edit product" : "Add product"}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <input className={inp} placeholder="Title" value={f.name} onChange={e => set("name", e.target.value)} />
          <input className={inp} placeholder="Category (e.g. Software, Games)" value={f.category} onChange={e => set("category", e.target.value)} />
          <input className={`${inp} sm:col-span-2`} placeholder="Description" value={f.description} onChange={e => set("description", e.target.value)} />
          <input className={inp} placeholder="Logo image URL (https://…)" value={f.logo_url} onChange={e => set("logo_url", e.target.value)} />
          <input className={inp} type="number" min="0" step="0.01" placeholder="Price (optional)" value={f.price} onChange={e => set("price", e.target.value)} />
          <label className="text-sm text-[#A5B5A9]">Daily account changes <input className={`${inp} ml-2 w-20`} type="number" min="0" max="50" value={f.daily_replacement_limit} onChange={e => set("daily_replacement_limit", Number(e.target.value))} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          {(["visible", "available", "transferable"] as const).map(k => <label key={k} className="flex items-center gap-2 capitalize"><input type="checkbox" className="accent-[#65D99A]" checked={f[k]} onChange={e => set(k, e.target.checked)} />{k}</label>)}
          <button className={`${btn} ml-auto`} onClick={save}>{editId ? "Save changes" : "Add product"}</button>
          {editId && <button className={ghost} onClick={() => { setEditId(""); setF(blank); }}>Cancel</button>}
        </div>
      </div>
      {el}{err && <p className="text-red-300">{err}</p>}
      <div className="space-y-3">
        {(data?.products ?? []).map((p: any) => (
          <div key={p.id} className={`${card} flex flex-wrap items-center gap-3`}>
            <div className="min-w-0 flex-1"><p className="font-medium">{p.name} <span className="text-sm text-[#A5B5A9]">{p.category}</span></p>
              <p className={`text-sm ${p.stock_available < 5 ? "text-amber-300" : "text-[#A5B5A9]"}`}>
                {p.stock_available} available · {p.stock_assigned} assigned · {p.stock_total} total{p.stock_available < 5 && " (low stock)"}</p></div>
            <button className={ghost} onClick={() => patch(p.id, { visible: !p.visible })}>{p.visible ? "Visible" : "Hidden"}</button>
            <button className={ghost} onClick={() => patch(p.id, { available: !p.available })}>{p.available ? "Available" : "Unavailable"}</button>
            <button className={ghost} onClick={() => edit(p)}>Edit</button>
            <button className={`${ghost} text-red-300`} onClick={() => confirm(`Delete ${p.name}?`) && run(async () => { await api("products/delete", { id: p.id }); load(); return "Product deleted"; })}>Delete</button>
          </div>))}
      </div>
    </div>
  );
}

function Stock() {
  const prods = useApi("products").data?.products ?? [];
  const [f, setF] = useState({ product: "", status: "", q: "" });
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const { data, err, load } = useApi(`stock?${qs}`);
  const [sel, setSel] = useState<string[]>([]);
  const [add, setAdd] = useState({ productId: "", payload: "", instructions: "", expiresAt: "" });
  const [csv, setCsv] = useState("");
  const { run, el } = useFlash();
  const pid = add.productId || prods[0]?.id || "";
  const bulk = (path: string, extra: object, label: string) => run(async () => { const d = await api(path, { ids: sel, ...extra }); setSel([]); load(); return `${label}: ${d.count} item(s)`; });
  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={`${card} space-y-3`}>
          <h3 className="font-medium">Add stock</h3>
          <ProductSelect prods={prods} value={pid} onChange={v => setAdd({ ...add, productId: v })} />
          <input className={`${inp} w-full`} placeholder="License key or access details" value={add.payload} onChange={e => setAdd({ ...add, payload: e.target.value })} />
          <input className={`${inp} w-full`} placeholder="Instructions (optional)" value={add.instructions} onChange={e => setAdd({ ...add, instructions: e.target.value })} />
          <label className="block text-sm text-[#A5B5A9]">Expires <input type="date" className={`${inp} ml-2`} value={add.expiresAt} onChange={e => setAdd({ ...add, expiresAt: e.target.value })} /></label>
          <button className={btn} disabled={!pid || !add.payload} onClick={() => run(async () => { await api("stock/add", { ...add, productId: pid }); setAdd({ ...add, payload: "" }); load(); return "Stock added"; })}>Add stock</button>
        </div>
        <div className={`${card} space-y-3`}>
          <h3 className="font-medium">Bulk upload (CSV)</h3>
          <p className="text-xs text-[#A5B5A9]">One item per line: key, instructions (optional), expiry YYYY-MM-DD (optional). Uses the product selected on the left.</p>
          <input type="file" accept=".csv,.txt" className="text-sm" onChange={async e => { const file = e.target.files?.[0]; if (file) setCsv(await file.text()); }} />
          <textarea className={`${inp} h-24 w-full font-mono`} value={csv} onChange={e => setCsv(e.target.value)} placeholder="AAAAA-BBBBB-CCCCC-DDDDD,Activate in Settings" />
          <button className={btn} disabled={!pid || !csv.trim()} onClick={() => run(async () => { const d = await api("stock/bulk", { productId: pid, csv }); setCsv(""); load(); return `Added ${d.added} items`; })}>Import</button>
        </div>
      </div>
      {el}
      <div className={`${card} space-y-3`}>
        <div className="flex flex-wrap gap-2">
          <ProductSelect all prods={prods} value={f.product} onChange={v => setF({ ...f, product: v })} />
          <select className={inp} value={f.status} onChange={e => setF({ ...f, status: e.target.value })} aria-label="Status">
            <option value="">All statuses</option>{["available", "assigned", "disabled", "expired"].map(s => <option key={s}>{s}</option>)}</select>
          <input className={inp} placeholder="Search by stock ID" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} />
          <span className="ml-auto flex gap-2">
            <button className={ghost} disabled={!sel.length} onClick={() => bulk("stock/status", { status: "disabled" }, "Disabled")}>Disable</button>
            <button className={ghost} disabled={!sel.length} onClick={() => bulk("stock/status", { status: "available" }, "Made available")}>Make available</button>
            <button className={`${ghost} text-red-300`} disabled={!sel.length} onClick={() => confirm(`Delete ${sel.length} unused item(s)?`) && bulk("stock/delete", {}, "Deleted")}>Delete</button>
          </span>
        </div>
        {err && <p className="text-red-300">{err}</p>}
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="text-[#A5B5A9]"><tr><th className="w-8" /><th>ID</th><th>Product</th><th>Status</th><th>Assigned to</th><th>Expires</th><th>Added</th></tr></thead>
          <tbody>{(data?.rows ?? []).map((r: any) => (
            <tr key={r.id} className="border-t border-white/5"><td><input type="checkbox" className="accent-[#65D99A]" checked={sel.includes(r.id)} onChange={() => setSel(toggleIn(sel, r.id))} /></td>
              <td className="py-2 font-mono text-xs">{r.id.slice(0, 8)}</td><td>{r.product}</td><td className="capitalize">{r.status}</td><td>{r.assigned_to ?? "—"}</td><td>{day(r.expires_at)}</td><td>{day(r.created_at)}</td></tr>))}</tbody>
        </table></div>
        {data && !data.rows.length && <p className="text-sm text-[#A5B5A9]">No stock matches these filters.</p>}
      </div>
    </div>
  );
}

function Keys() {
  const prods = useApi("products").data?.products ?? [];
  const [g, setG] = useState({ productId: "", quantity: 100, prefix: "", charset: "safe", custom: "", expiresAt: "", maxRedemptions: 1, status: "active" });
  const [f, setF] = useState({ state: "", product: "", q: "" });
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const { data, err, load } = useApi(`keys?${qs}`);
  const [sel, setSel] = useState<string[]>([]);
  const [made, setMade] = useState<string[]>([]);
  const { run, el } = useFlash();
  const pid = g.productId || prods[0]?.id || "";
  const set = (k: string, v: any) => setG(x => ({ ...x, [k]: v }));
  const bulk = (path: string, extra: object, label: string) => run(async () => { const d = await api(path, { ids: sel, ...extra }); setSel([]); load(); return `${label}: ${d.count} key(s)`; });
  return (
    <div className="space-y-6">
      <div className={`${card} space-y-3`}>
        <h3 className="font-medium">Generate keys</h3>
        <div className="flex flex-wrap items-center gap-2">
          <ProductSelect prods={prods} value={pid} onChange={v => set("productId", v)} />
          {[1, 100, 500, 1000].map(n => <button key={n} className={g.quantity === n ? btn : ghost} onClick={() => set("quantity", n)}>{n === 1 ? "Single" : n}</button>)}
          <input className={`${inp} w-28`} type="number" min="1" max="5000" value={g.quantity} onChange={e => set("quantity", Number(e.target.value))} aria-label="Custom quantity" />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <input className={inp} placeholder="Prefix (max 8, optional)" maxLength={8} value={g.prefix} onChange={e => set("prefix", e.target.value)} />
          <select className={inp} value={g.charset} onChange={e => set("charset", e.target.value)} aria-label="Characters">
            <option value="safe">Letters + numbers, no look-alikes</option><option value="alnum">All letters + numbers</option><option value="custom">Custom characters</option></select>
          {g.charset === "custom" && <input className={inp} placeholder="Allowed characters, e.g. ABC123XYZ789" value={g.custom} onChange={e => set("custom", e.target.value)} />}
          <label className="text-sm text-[#A5B5A9]">Expires <input type="date" className={`${inp} ml-2`} value={g.expiresAt} onChange={e => set("expiresAt", e.target.value)} /></label>
          <label className="text-sm text-[#A5B5A9]">Max redemptions <input type="number" min="1" className={`${inp} ml-2 w-20`} value={g.maxRedemptions} onChange={e => set("maxRedemptions", Number(e.target.value))} /></label>
          <select className={inp} value={g.status} onChange={e => set("status", e.target.value)} aria-label="Initial status"><option value="active">Active</option><option value="disabled">Disabled</option></select>
        </div>
        <p className="text-xs text-[#A5B5A9]">Keys are always 16 characters (the prefix counts toward the 16) and are saved to the database the moment they are generated.</p>
        <button className={btn} disabled={!pid} onClick={() => run(async () => { const d = await api("keys/generate", { ...g, productId: pid }); setMade(d.codes); load(); return `Generated ${d.count} keys`; })}>Generate</button>
        {made.length > 0 && <textarea readOnly className={`${inp} h-32 w-full font-mono`} value={made.join("\n")} aria-label="Generated keys" />}
      </div>
      {el}
      <div className={`${card} space-y-3`}>
        <div className="flex flex-wrap gap-2">
          <select className={inp} value={f.state} onChange={e => setF({ ...f, state: e.target.value })} aria-label="Status">
            <option value="">All statuses</option>{["active", "redeemed", "expired", "disabled"].map(s => <option key={s}>{s}</option>)}</select>
          <ProductSelect all prods={prods} value={f.product} onChange={v => setF({ ...f, product: v })} />
          <input className={inp} placeholder="Search key" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} />
          <span className="ml-auto flex flex-wrap gap-2">
            <button className={ghost} disabled={!sel.length} onClick={() => bulk("keys/status", { status: "active" }, "Activated")}>Activate</button>
            <button className={ghost} disabled={!sel.length} onClick={() => bulk("keys/status", { status: "disabled" }, "Deactivated")}>Deactivate</button>
            <button className={`${ghost} text-red-300`} disabled={!sel.length} onClick={() => confirm(`Delete unused keys among the ${sel.length} selected?`) && bulk("keys/delete", {}, "Deleted")}>Delete unused</button>
            <a className={ghost} href={`/api/admin/keys/export?${qs}`}>Export CSV</a>
          </span>
        </div>
        {err && <p className="text-red-300">{err}</p>}
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="text-[#A5B5A9]"><tr><th className="w-8" /><th>Key</th><th>Product</th><th>Status</th><th>Created</th><th>Expires</th><th>Redeemed by</th><th>Redeemed</th></tr></thead>
          <tbody>{(data?.rows ?? []).map((r: any) => (
            <tr key={r.id} className="border-t border-white/5"><td><input type="checkbox" className="accent-[#65D99A]" checked={sel.includes(r.id)} onChange={() => setSel(toggleIn(sel, r.id))} /></td>
              <td className="py-2 font-mono text-xs">{r.code.match(/.{4}/g).join("-")}</td><td>{r.product}</td><td className="capitalize">{r.state}</td>
              <td>{day(r.created_at)}</td><td>{day(r.expires_at)}</td><td>{r.redeemed_by ?? "—"}</td><td>{day(r.redeemed_at)}</td></tr>))}</tbody>
        </table></div>
        {data && !data.rows.length && <p className="text-sm text-[#A5B5A9]">No keys match these filters. Showing the newest 200 at most.</p>}
      </div>
    </div>
  );
}

const TABS = [["overview", "Overview"], ["products", "Products"], ["stock", "Stock"], ["keys", "Keys"], ["customers", "Customers"], ["orders", "Orders"], ["alerts", "Alerts"]] as const;
export default function AdminApp({ email, role }: { email: string; role: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("overview");
  return (
    <div className="min-h-screen bg-[#071B10] text-[#F5F7F5] md:flex">
      <nav className="flex items-center gap-1 overflow-x-auto border-b border-white/10 bg-[#102719] p-3 md:w-56 md:flex-col md:items-stretch md:border-b-0 md:border-r">
        <p className="px-3 py-2 text-lg font-semibold text-[#65D99A]">{BRAND} Admin</p>
        {TABS.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-2 text-left text-sm transition ${tab === k ? "bg-[#153522] text-[#65D99A]" : "text-[#A5B5A9] hover:bg-white/5"}`}>{l}</button>)}
        <div className="ml-auto text-xs text-[#A5B5A9] md:ml-0 md:mt-auto md:px-3">
          <p className="hidden md:block">{email} ({role})</p>
          <button className="mt-1 hover:text-white" onClick={async () => { await api("logout", {}); router.push("/admin/login"); }}>Log out</button>
        </div>
      </nav>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        {tab === "overview" && <Overview />}{tab === "products" && <Products />}{tab === "stock" && <Stock />}{tab === "keys" && <Keys />}{tab === "customers" && <Customers />}{tab === "orders" && <Orders />}{tab === "alerts" && <Alerts />}
      </main>
    </div>
  );
}

function Customers() {
  const [q, setQ] = useState("");
  const { data, err, load } = useApi(`customers?q=${encodeURIComponent(q)}`);
  const { run, el } = useFlash();
  const act = (path: string, id: string, extra: object, msg: string) => run(async () => { await api(path, { id, ...extra }); load(); return msg; });
  return (
    <div className={`${card} space-y-3`}>
      <input className={`${inp} w-full sm:w-72`} placeholder="Search username or email" value={q} onChange={e => setQ(e.target.value)} />
      {el}{err && <p className="text-red-300">{err}</p>}
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="text-[#A5B5A9]"><tr><th>Username</th><th>Email</th><th>Status</th><th>Orders</th><th>Replacements</th><th>Last login</th><th /></tr></thead>
        <tbody>{(data?.rows ?? []).map((c: any) => (
          <tr key={c.id} className="border-t border-white/5"><td className="py-2">{c.username}</td><td>{c.email}</td>
            <td className={c.status === "suspended" ? "text-red-300" : ""}>{c.status}</td><td>{c.orders}</td><td>{c.replacements}</td><td>{day(c.last_login_at)}</td>
            <td className="space-x-2 whitespace-nowrap text-right">
              <button className={ghost} onClick={() => act("customers/reset-sessions", c.id, {}, "Sessions reset")}>Reset sessions</button>
              <button className={ghost} onClick={() => act("customers/status", c.id, { status: c.status === "active" ? "suspended" : "active" }, c.status === "active" ? "Suspended" : "Reactivated")}>{c.status === "active" ? "Suspend" : "Reactivate"}</button>
            </td></tr>))}</tbody>
      </table></div>
    </div>
  );
}

function Orders() {
  const { data, err } = useApi("orders");
  return (
    <div className={`${card} overflow-x-auto`}>
      {err && <p className="text-red-300">{err}</p>}
      <table className="w-full text-left text-sm">
        <thead className="text-[#A5B5A9]"><tr><th>Order</th><th>Customer</th><th>Product</th><th>Key</th><th>Status</th><th>Replacements</th><th>Date</th></tr></thead>
        <tbody>{(data?.rows ?? []).map((o: any) => (
          <tr key={o.id} className="border-t border-white/5"><td className="py-2 font-mono text-xs">{o.id.slice(0, 8)}</td><td>{o.username}</td><td>{o.product}</td>
            <td className="font-mono text-xs">{o.key_code?.match(/.{4}/g).join("-")}</td><td className="capitalize">{o.delivery_status}</td><td>{o.replacements}</td><td>{day(o.created_at)}</td></tr>))}</tbody>
      </table>
      {data && !data.rows.length && <p className="text-sm text-[#A5B5A9]">No orders yet.</p>}
    </div>
  );
}

function Alerts() {
  const { data, err } = useApi("alerts");
  return (
    <div className={`${card} space-y-2`}>
      {err && <p className="text-red-300">{err}</p>}
      {(data?.rows ?? []).map((a: any, i: number) => <p key={i} className="border-t border-white/5 pt-2 text-sm first:border-0 first:pt-0"><b>{a.title}</b> {a.body} <span className="text-[#A5B5A9]">{new Date(a.created_at).toLocaleString()}</span></p>)}
      {data && !data.rows.length && <p className="text-sm text-[#A5B5A9]">No alerts. Low-stock, out-of-stock and unusual-replacement alerts appear here.</p>}
    </div>
  );
}
