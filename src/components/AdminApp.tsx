"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingBag,
  Boxes,
  KeyRound,
  Users,
  ReceiptText,
  LifeBuoy,
  Bell,
  Settings,
  LogOut,
  Menu,
  X,
  Download,
  Megaphone,
  Ticket,
  Flame,
  Gift,
  Palette,
  Sparkles,
  Tv,
} from "lucide-react";
import {
  THEME_PRESETS,
  normalizeSiteTheme,
  resolveThemeColors,
  type SiteTheme,
} from "@/lib/theme";
import DeliveryInstructionsEditor from "./DeliveryInstructionsEditor";
import ManageStockPanel from "./ManageStockPanel";
import SupportAdminPanel from "./SupportAdminPanel";
import AdminPagination from "./AdminPagination";
import AdminSecurityPanel from "./AdminSecurityPanel";
import DiscordPosterPanel from "./DiscordPosterPanel";
import DiscordTicketBotPanel from "./DiscordTicketBotPanel";
import DiscordAutoPurgePanel from "./DiscordAutoPurgePanel";
import GiveawaysAdminPanel from "./GiveawaysAdminPanel";
import NfTokenGeneratorPanel from "./NfTokenGeneratorPanel";

async function api(path: string, body?: unknown) {
  const r = await fetch(
    `/api/admin/${path}`,
    body === undefined
      ? { cache: "no-store" }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
  );
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? "Request failed");
  return d;
}

function useApi(path: string) {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    api(path)
      .then((d) => {
        setData(d);
        setErr("");
      })
      .catch((e) => setErr(e.message));
  }, [path]);
  useEffect(() => {
    load();
  }, [load]);
  return { data, err, load };
}

function useFlash() {
  const [m, setM] = useState<{ ok: boolean; t: string } | null>(null);
  const run = async (fn: () => Promise<string | void>) => {
    try {
      const msg = await fn();
      setM({ ok: true, t: msg || "Done" });
    } catch (e: unknown) {
      setM({ ok: false, t: (e as Error).message });
    }
  };
  const el = m && (
    <p
      role="status"
      className={`rounded-[10px] px-4 py-2.5 text-sm ${
        m.ok ? "border border-emerald-200 bg-emerald-50 text-emerald-700" : "border border-red-200 bg-red-50 text-red-700"
      }`}
    >
      {m.t}
    </p>
  );
  return { run, el };
}

const card = "rounded-[20px] bg-white p-6 text-[#151717] shadow-xl shadow-black/25";
const inp =
  "rounded-[10px] border-[1.5px] border-[#ecedec] bg-white px-3 py-2 text-sm text-[#151717] placeholder:text-[#6b7280] outline-none transition focus:border-[#2d79f3]";
const btn =
  "rounded-[10px] bg-[#151717] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#252727] disabled:opacity-50";
const ghost =
  "rounded-[10px] border border-[#ecedec] bg-white px-3 py-2 text-sm font-medium text-[#151717] transition hover:border-[#2d79f3] disabled:opacity-50";
const day = (d?: string | null) => (d ? new Date(d).toLocaleDateString() : "—");
const toggleIn = (a: string[], id: string) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]);

async function uploadImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => (typeof r.result === "string" ? resolve(r.result) : reject(new Error("Read failed")));
    r.onerror = () => reject(new Error("Read failed"));
    r.readAsDataURL(file);
  });
  const res = await api("upload", { dataUrl });
  return res.url;
}

function ProductSelect({
  prods,
  value,
  onChange,
  all,
}: {
  prods: any[];
  value: string;
  onChange: (v: string) => void;
  all?: boolean;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inp} aria-label="Product">
      {all && <option value="">All products</option>}
      {prods.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

function Overview() {
  const [recentPage, setRecentPage] = useState(1);
  const { data: s, err } = useApi(`stats?recentPage=${recentPage}`);
  if (err) return <p className="text-red-600">{err}</p>;
  if (!s) return <div className="h-48 animate-pulse rounded-[20px] bg-white/10" />;
  const tiles: [string, number][] = [
    ["Registered customers", s.customers],
    ["Total generated keys", s.keys_total],
    ["Available keys", s.keys_available],
    ["Redeemed keys", s.keys_redeemed],
    ["Expired keys", s.keys_expired],
    ["Total inventory", s.stock_total],
    ["Available inventory", s.stock_available],
    ["Delivered products", s.delivered],
    ["Today's redemptions", s.redeemed_today],
    ["Open support tickets", s.open_tickets],
  ];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-white">Admin Overview</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {tiles.map(([label, val]) => (
          <div key={label} className={card}>
            <p className="text-3xl font-bold text-[#2d79f3]">{val}</p>
            <p className="mt-1 text-xs text-[#6b7280]">{label}</p>
          </div>
        ))}
      </div>
      <div className={`${card} space-y-3`}>
        <h2 className="font-semibold">Recent Customer Activity</h2>
        {s.recent.length === 0 ? (
          <p className="text-sm text-[#6b7280]">No redemptions yet.</p>
        ) : (
          s.recent.map((r: any, i: number) => (
            <p key={i} className="border-t border-[#ecedec] py-2 text-sm first:border-0">
              <strong className="text-[#151717]">{r.username}</strong> redeemed{" "}
              <span className="text-[#2d79f3]">{r.product}</span>{" "}
              <span className="text-xs text-[#6b7280]">on {new Date(r.created_at).toLocaleString()}</span>
            </p>
          ))
        )}
        <AdminPagination
          page={recentPage}
          total={s.recentTotal ?? s.recent.length}
          pageSize={s.recentPageSize ?? 20}
          onPage={setRecentPage}
        />
      </div>
    </div>
  );
}

const blankProduct = {
  name: "",
  description: "",
  category: "",
  logo_url: "",
  price: "",
  visible: true,
  available: true,
  transferable: false,
  transfer_rules: "",
  daily_replacement_limit: 10,
  delivery_instructions: "",
  delivery_order: "fifo",
  low_stock_threshold: 5,
  purchase_url: "",
  walkthrough_android_url: "",
  walkthrough_ios_url: "",
};

function Products() {
  const { data, err, load } = useApi("products");
  const [f, setF] = useState<any>(blankProduct);
  const [editId, setEditId] = useState("");
  const [manageProductId, setManageProductId] = useState<string | null>(null);
  const { run, el } = useFlash();
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));

  const payload = () => {
    const { price, ...rest } = f;
    return {
      ...rest,
      price_cents: price === "" ? null : Math.round(Number(price) * 100),
      low_stock_threshold: Number(rest.low_stock_threshold ?? 5),
    };
  };

  const save = () =>
    run(async () => {
      await api(editId ? "products/update" : "products", editId ? { id: editId, ...payload() } : payload());
      setF(blankProduct);
      setEditId("");
      load();
      return editId ? "Product updated" : "Product added";
    });

  const patch = (id: string, p: object) =>
    run(async () => {
      await api("products/update", { id, ...p });
      load();
    });

  const edit = (p: any) => {
    setEditId(p.id);
    setF({
      ...blankProduct,
      ...p,
      description: p.description ?? "",
      category: p.category ?? "",
      logo_url: p.logo_url ?? "",
      transfer_rules: p.transfer_rules ?? "",
      delivery_instructions: p.delivery_instructions ?? "",
      delivery_order: p.delivery_order ?? "fifo",
      low_stock_threshold: p.low_stock_threshold ?? 5,
      purchase_url: p.purchase_url ?? "",
      walkthrough_android_url: p.walkthrough_android_url ?? "",
      walkthrough_ios_url: p.walkthrough_ios_url ?? "",
      price: p.price_cents == null ? "" : p.price_cents / 100,
    });
  };

  const editingProduct = (data?.products ?? []).find((p: any) => p.id === editId) ?? null;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-white">Product Management</h1>
      <div className={`${card} space-y-4`}>
        <h2 className="font-semibold">{editId ? "Edit product" : "Add product"}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <input className={inp} placeholder="Product title" value={f.name} onChange={(e) => set("name", e.target.value)} />
          <input
            className={inp}
            placeholder="Category (e.g. Netflix, Spotify, Software)"
            value={f.category}
            onChange={(e) => set("category", e.target.value)}
          />
          <input
            className={`${inp} sm:col-span-2`}
            placeholder="Description"
            value={f.description}
            onChange={(e) => set("description", e.target.value)}
          />
          <div className="flex items-center gap-2">
            <input
              className={`${inp} flex-1`}
              placeholder="Logo URL or upload image ->"
              value={f.logo_url}
              onChange={(e) => set("logo_url", e.target.value)}
            />
            <label className={`${ghost} cursor-pointer whitespace-nowrap text-xs`}>
              Upload Logo
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) run(async () => { set("logo_url", await uploadImage(file)); return "Logo uploaded"; });
                }}
              />
            </label>
          </div>
          <input
            className={inp}
            type="number"
            min="0"
            step="0.01"
            placeholder="Price USD (optional)"
            value={f.price}
            onChange={(e) => set("price", e.target.value)}
          />
          <label className="text-sm text-[#6b7280]">
            Daily replacement limit{" "}
            <input
              className={`${inp} ml-2 w-20`}
              type="number"
              min="0"
              max="50"
              value={f.daily_replacement_limit}
              onChange={(e) => set("daily_replacement_limit", Number(e.target.value))}
            />
          </label>
          <input
            className={inp}
            placeholder="Transfer rules (optional)"
            value={f.transfer_rules}
            onChange={(e) => set("transfer_rules", e.target.value)}
          />
          <input
            className={`${inp} sm:col-span-2`}
            placeholder="Buy Key Link — Discord, Telegram, Store URL, WhatsApp, or /path (optional)"
            value={f.purchase_url}
            onChange={(e) => set("purchase_url", e.target.value)}
          />
          <input
            className={inp}
            placeholder="Mobile Walkthrough Video URL — Android MP4/link (optional)"
            value={f.walkthrough_android_url}
            onChange={(e) => set("walkthrough_android_url", e.target.value)}
          />
          <input
            className={inp}
            placeholder="Mobile Walkthrough Video URL — iOS MP4/link (optional)"
            value={f.walkthrough_ios_url}
            onChange={(e) => set("walkthrough_ios_url", e.target.value)}
          />
        </div>

        {/* Stock Card & Delivery Order Section */}
        <div className="space-y-3 rounded-[14px] border border-[#ecedec] bg-[#fafafa] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[#151717]">Stock &amp; Delivery Settings</p>
              <p className="text-xs text-[#6b7280]">
                {editingProduct
                  ? `${editingProduct.stock_available} items in stock · ${editingProduct.stock_assigned} sold`
                  : "Configure how inventory is picked and when low-stock alerts fire"}
              </p>
            </div>
            {editingProduct && (
              <button
                type="button"
                onClick={() => setManageProductId(editingProduct.id)}
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#2d79f3]/30 bg-[#2d79f3]/10 px-3.5 py-2 text-xs font-semibold text-[#2d79f3] transition hover:bg-[#2d79f3]/15"
              >
                <Boxes className="h-3.5 w-3.5" /> Manage Stock
              </button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-[#6b7280]">
              Delivery order
              <select
                value={f.delivery_order}
                onChange={(e) => set("delivery_order", e.target.value)}
                className={inp}
              >
                <option value="fifo">FIFO (Oldest stock first)</option>
                <option value="lifo">LIFO (Newest stock first)</option>
                <option value="random">Random selection</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-[#6b7280]">
              Low-stock alert threshold
              <input
                type="number"
                min="0"
                max="500"
                value={f.low_stock_threshold}
                onChange={(e) => set("low_stock_threshold", Number(e.target.value))}
                className={inp}
              />
            </label>
          </div>
        </div>

        {/* Rich-Text Product Delivery Instructions */}
        <DeliveryInstructionsEditor
          value={f.delivery_instructions}
          onChange={(html) => set("delivery_instructions", html)}
          productName={f.name}
          resetKey={editId || "new"}
        />

        <div className="flex flex-wrap items-center gap-4 text-sm">
          {(["visible", "available", "transferable"] as const).map((k) => (
            <label key={k} className="flex items-center gap-2 capitalize">
              <input
                type="checkbox"
                className="accent-[#2d79f3]"
                checked={f[k]}
                onChange={(e) => set(k, e.target.checked)}
              />
              {k}
            </label>
          ))}
          <button className={`${btn} ml-auto`} onClick={save}>
            {editId ? "Save changes" : "Add product"}
          </button>
          {editId && (
            <button
              className={ghost}
              onClick={() => {
                setEditId("");
                setF(blankProduct);
              }}
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {el}
      {err && <p className="text-red-600">{err}</p>}

      <div className="space-y-3">
        {(data?.products ?? []).map((p: any) => {
          const threshold = p.low_stock_threshold ?? 5;
          const isLow = p.stock_available <= threshold;
          return (
            <div key={p.id} className={`${card} flex flex-wrap items-center gap-3`}>
              {p.logo_url ? (
                <img src={p.logo_url} alt="" className="h-10 w-10 rounded-xl object-cover" />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2d79f3]/10 font-bold text-[#2d79f3]">
                  {p.name[0]}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {p.name} <span className="text-xs text-[#6b7280]">{p.category}</span>
                  {p.purchase_url && (
                    <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Buy Link
                    </span>
                  )}
                </p>
                <p className={`text-xs ${p.stock_available === 0 ? "text-red-600 font-medium" : isLow ? "text-amber-600 font-medium" : "text-[#6b7280]"}`}>
                  {p.stock_available} in stock · {p.stock_assigned} sold · {p.stock_total} total
                  {p.stock_available === 0 ? " (out of stock)" : isLow ? " (low stock)" : ""} · {(p.delivery_order ?? "fifo").toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#2d79f3]/30 bg-[#2d79f3]/10 px-3 py-2 text-xs font-semibold text-[#2d79f3] transition hover:bg-[#2d79f3]/15"
                onClick={() => setManageProductId(p.id)}
              >
                <Boxes className="h-3.5 w-3.5" /> Manage Stock
              </button>
              <button className={ghost} onClick={() => patch(p.id, { visible: !p.visible })}>
                {p.visible ? "Visible" : "Hidden"}
              </button>
              <button className={ghost} onClick={() => patch(p.id, { available: !p.available })}>
                {p.available ? "Available" : "Unavailable"}
              </button>
              <button className={ghost} onClick={() => edit(p)}>
                Edit
              </button>
              <button
                className={`${ghost} text-red-600`}
                onClick={() =>
                  confirm(`Delete ${p.name}?`) &&
                  run(async () => {
                    await api("products/delete", { id: p.id });
                    load();
                    return "Product deleted";
                  })
                }
              >
                Delete
              </button>
            </div>
          );
        })}
      </div>

      {manageProductId && (
        <ManageStockPanel
          modal
          products={data?.products ?? []}
          initialProductId={manageProductId}
          onClose={() => setManageProductId(null)}
          onStockChanged={load}
        />
      )}
    </div>
  );
}

function Stock() {
  const { data, load } = useApi("products");
  const prods = data?.products ?? [];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-white">Stock &amp; Inventory Management</h1>
      <ManageStockPanel products={prods} onStockChanged={load} />
    </div>
  );
}

function Keys() {
  const prods = useApi("products").data?.products ?? [];
  const [g, setG] = useState({
    productId: "",
    quantity: 100,
    length: 16,
    prefix: "",
    charset: "safe",
    custom: "",
    expiresAt: "",
    maxRedemptions: 1,
    status: "active",
  });
  const [f, setF] = useState({ state: "", product: "", q: "" });
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const { data, err, load } = useApi(`keys?${qs}${qs ? "&" : ""}page=${page}&pageSize=20`);
  const [sel, setSel] = useState<string[]>([]);
  const [made, setMade] = useState<string[]>([]);
  const { run, el } = useFlash();
  const pid = g.productId || prods[0]?.id || "";
  const set = (k: string, v: any) => setG((x) => ({ ...x, [k]: v }));

  const bulk = (path: string, extra: object, label: string) =>
    run(async () => {
      const d = await api(path, { ids: sel, ...extra });
      setSel([]);
      load();
      return `${label}: ${d.count} key(s)`;
    });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-white">Key Generator &amp; Verification</h1>

      <div className={`${card} space-y-3`}>
        <h2 className="font-semibold">Generate Redeem Keys</h2>
        <div className="flex flex-wrap items-center gap-2">
          <ProductSelect prods={prods} value={pid} onChange={(v) => set("productId", v)} />
          {[1, 100, 500, 1000].map((n) => (
            <button key={n} className={g.quantity === n ? btn : ghost} onClick={() => set("quantity", n)}>
              {n === 1 ? "Single" : `Bulk ${n}`}
            </button>
          ))}
          <input
            className={`${inp} w-28`}
            type="number"
            min="1"
            max="5000"
            value={g.quantity}
            onChange={(e) => set("quantity", Number(e.target.value))}
            aria-label="Custom quantity"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-[#6b7280]">
            Key length
            <input
              type="number"
              min="8"
              max="32"
              className={`${inp} mt-1 w-full`}
              value={g.length}
              onChange={(e) => set("length", Number(e.target.value))}
            />
          </label>
          <label className="text-xs text-[#6b7280]">
            Prefix (max 8)
            <input
              className={`${inp} mt-1 w-full`}
              maxLength={8}
              placeholder="e.g. KG"
              value={g.prefix}
              onChange={(e) => set("prefix", e.target.value)}
            />
          </label>
          <label className="text-xs text-[#6b7280]">
            Characters
            <select
              className={`${inp} mt-1 w-full`}
              value={g.charset}
              onChange={(e) => set("charset", e.target.value)}
            >
              <option value="safe">Safe alnum (no I/O/0/1)</option>
              <option value="alnum">All A-Z + 0-9</option>
              <option value="custom">Custom alphabet</option>
            </select>
          </label>
          {g.charset === "custom" && (
            <input
              className={`${inp} sm:col-span-3`}
              placeholder="Custom allowed characters (min 10 unique)"
              value={g.custom}
              onChange={(e) => set("custom", e.target.value)}
            />
          )}
          <label className="text-xs text-[#6b7280]">
            Expiration date
            <input
              type="date"
              className={`${inp} mt-1 w-full`}
              value={g.expiresAt}
              onChange={(e) => set("expiresAt", e.target.value)}
            />
          </label>
          <label className="text-xs text-[#6b7280]">
            Max redemptions
            <input
              type="number"
              min="1"
              className={`${inp} mt-1 w-full`}
              value={g.maxRedemptions}
              onChange={(e) => set("maxRedemptions", Number(e.target.value))}
            />
          </label>
          <label className="text-xs text-[#6b7280]">
            Initial status
            <select
              className={`${inp} mt-1 w-full`}
              value={g.status}
              onChange={(e) => set("status", e.target.value)}
            >
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </label>
        </div>

        <button
          className={btn}
          disabled={!pid}
          onClick={() =>
            run(async () => {
              const d = await api("keys/generate", { ...g, productId: pid });
              setMade(d.codes);
              load();
              return `Generated ${d.count} unique key(s)`;
            })
          }
        >
          Generate &amp; Register Keys
        </button>

        {made.length > 0 && (
          <textarea
            readOnly
            className={`${inp} h-32 w-full font-mono text-xs`}
            value={made.join("\n")}
            aria-label="Generated keys"
          />
        )}
      </div>

      {el}

      <div className={`${card} space-y-3`}>
        <div className="flex flex-wrap gap-2">
          <select
            className={inp}
            value={f.state}
            onChange={(e) => {
              setPage(1);
              setF({ ...f, state: e.target.value });
            }}
            aria-label="Status"
          >
            <option value="">All statuses</option>
            {["active", "redeemed", "expired", "disabled"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <ProductSelect
            all
            prods={prods}
            value={f.product}
            onChange={(v) => {
              setPage(1);
              setF({ ...f, product: v });
            }}
          />
          <input
            className={inp}
            placeholder="Search key"
            value={f.q}
            onChange={(e) => {
              setPage(1);
              setF({ ...f, q: e.target.value });
            }}
          />
          <span className="ml-auto flex flex-wrap gap-2">
            <button className={ghost} disabled={!sel.length} onClick={() => bulk("keys/status", { status: "active" }, "Activated")}>
              Activate
            </button>
            <button className={ghost} disabled={!sel.length} onClick={() => bulk("keys/status", { status: "disabled" }, "Deactivated")}>
              Deactivate
            </button>
            <button
              className={`${ghost} text-red-600`}
              disabled={!sel.length}
              onClick={() => confirm(`Delete unused keys among ${sel.length} selected?`) && bulk("keys/delete", {}, "Deleted")}
            >
              Delete unused
            </button>
            <a className={ghost} href={`/api/admin/keys/export?${qs}`}>
              Export CSV
            </a>
          </span>
        </div>

        {err && <p className="text-red-600">{err}</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-[#6b7280]">
              <tr>
                <th className="w-8 p-2" />
                <th className="p-2">Key</th>
                <th className="p-2">Product</th>
                <th className="p-2">Status</th>
                <th className="p-2">Created</th>
                <th className="p-2">Expires</th>
                <th className="p-2">Redeemed By</th>
                <th className="p-2">Redeemed At</th>
              </tr>
            </thead>
            <tbody>
              {(data?.rows ?? []).map((r: any) => (
                <tr key={r.id} className="border-t border-[#ecedec]">
                  <td className="p-2">
                    <input
                      type="checkbox"
                      className="accent-[#2d79f3]"
                      checked={sel.includes(r.id)}
                      onChange={() => setSel(toggleIn(sel, r.id))}
                    />
                  </td>
                  <td className="p-2 font-mono text-xs">{r.code.match(/.{1,4}/g)?.join("-")}</td>
                  <td className="p-2">{r.product}</td>
                  <td className="p-2 capitalize">{r.state}</td>
                  <td className="p-2">{day(r.created_at)}</td>
                  <td className="p-2">{day(r.expires_at)}</td>
                  <td className="p-2">{r.redeemed_by ?? "—"}</td>
                  <td className="p-2">{day(r.redeemed_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <AdminPagination
          page={page}
          total={data?.total ?? (data?.rows?.length ?? 0)}
          pageSize={data?.pageSize ?? 20}
          onPage={setPage}
        />
      </div>
    </div>
  );
}

function Customers() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const { data, err, load } = useApi(`customers?q=${encodeURIComponent(q)}&page=${page}&pageSize=20`);
  const [detail, setDetail] = useState<any | null>(null);
  const { run, el } = useFlash();

  const act = (path: string, id: string, extra: object, msg: string) =>
    run(async () => {
      await api(path, { id, ...extra });
      load();
      return msg;
    });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-white">Customer Management</h1>
      <div className={`${card} space-y-3`}>
        <input
          className={`${inp} w-full sm:w-80`}
          placeholder="Search username or email"
          value={q}
          onChange={(e) => {
            setPage(1);
            setQ(e.target.value);
          }}
        />
        {el}
        {err && <p className="text-red-600">{err}</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-[#6b7280]">
              <tr>
                <th className="p-2">Username</th>
                <th className="p-2">Email</th>
                <th className="p-2">Status</th>
                <th className="p-2">Orders</th>
                <th className="p-2">Replacements</th>
                <th className="p-2">Last Login</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {(data?.rows ?? []).map((c: any) => (
                <tr key={c.id} className="border-t border-[#ecedec]">
                  <td className="p-2 font-medium">{c.username}</td>
                  <td className="p-2">{c.email}</td>
                  <td className={`p-2 capitalize ${c.status === "suspended" ? "text-red-600" : "text-[#2d79f3]"}`}>
                    {c.status}
                  </td>
                  <td className="p-2">{c.orders}</td>
                  <td className="p-2">{c.replacements}</td>
                  <td className="p-2">{day(c.last_login_at)}</td>
                  <td className="space-x-2 whitespace-nowrap p-2 text-right">
                    <button
                      className={ghost}
                      onClick={async () => setDetail(await api(`customers/detail?id=${c.id}`))}
                    >
                      Inspect
                    </button>
                    <button
                      className={ghost}
                      onClick={() => act("customers/reset-sessions", c.id, {}, "Customer sessions reset")}
                    >
                      Reset sessions
                    </button>
                    <button
                      className={ghost}
                      onClick={() =>
                        act(
                          "customers/status",
                          c.id,
                          { status: c.status === "active" ? "suspended" : "active" },
                          c.status === "active" ? "Customer suspended" : "Customer reactivated"
                        )
                      }
                    >
                      {c.status === "active" ? "Suspend" : "Reactivate"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <AdminPagination
          page={page}
          total={data?.total ?? (data?.rows?.length ?? 0)}
          pageSize={data?.pageSize ?? 20}
          onPage={setPage}
        />
      </div>

      {detail && (
        <div className={`${card} space-y-4 border-[#2d79f3]/40`}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">
              {detail.customer.username} ({detail.customer.email})
            </h2>
            <button className={ghost} onClick={() => setDetail(null)}>
              Close
            </button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-medium text-[#6b7280]">Orders &amp; Redeemed Products</h3>
              {detail.orders.length === 0 ? (
                <p className="text-xs text-[#6b7280]">No orders.</p>
              ) : (
                detail.orders.map((o: any) => (
                  <p key={o.id} className="border-t border-[#ecedec] py-1.5 text-xs">
                    <strong>{o.product}</strong> · {o.delivery_status} · {o.replacements} replacements ({day(o.created_at)})
                  </p>
                ))
              )}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-medium text-[#6b7280]">Replacement History</h3>
              {detail.replacements.length === 0 ? (
                <p className="text-xs text-[#6b7280]">No replacements.</p>
              ) : (
                detail.replacements.map((r: any) => (
                  <p key={r.id} className="border-t border-[#ecedec] py-1.5 text-xs">
                    <strong>{r.product}</strong> — {r.reason || "No reason"} ({day(r.created_at)})
                  </p>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function OrdersAndReplacements() {
  const [ordersPage, setOrdersPage] = useState(1);
  const [repsPage, setRepsPage] = useState(1);
  const { data: orders, err } = useApi(`orders?page=${ordersPage}&pageSize=20`);
  const { data: reps } = useApi(`replacements?page=${repsPage}&pageSize=20`);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-white">Orders &amp; Replacements</h1>
      <div className={`${card} space-y-3`}>
        <h2 className="font-semibold">All Orders</h2>
        {err && <p className="text-red-600">{err}</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-[#6b7280]">
              <tr>
                <th className="p-2">Order</th>
                <th className="p-2">Customer</th>
                <th className="p-2">Product</th>
                <th className="p-2">Key</th>
                <th className="p-2">Status</th>
                <th className="p-2">Replacements</th>
                <th className="p-2">Date</th>
              </tr>
            </thead>
            <tbody>
              {(orders?.rows ?? []).map((o: any) => (
                <tr key={o.id} className="border-t border-[#ecedec]">
                  <td className="p-2 font-mono text-xs">{o.id.slice(0, 8)}</td>
                  <td className="p-2">{o.username}</td>
                  <td className="p-2">{o.product}</td>
                  <td className="p-2 font-mono text-xs">{o.key_code?.match(/.{1,4}/g)?.join("-") ?? "Transfer"}</td>
                  <td className="p-2 capitalize">{o.delivery_status}</td>
                  <td className="p-2">{o.replacements}</td>
                  <td className="p-2">{new Date(o.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <AdminPagination
          page={ordersPage}
          total={orders?.total ?? (orders?.rows?.length ?? 0)}
          pageSize={orders?.pageSize ?? 20}
          onPage={setOrdersPage}
        />
      </div>

      <div className={`${card} space-y-3`}>
        <h2 className="font-semibold">Account Replacement Log</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-[#6b7280]">
              <tr>
                <th className="p-2">Date</th>
                <th className="p-2">Customer</th>
                <th className="p-2">Product</th>
                <th className="p-2">Old Stock</th>
                <th className="p-2">New Stock</th>
                <th className="p-2">Reason</th>
              </tr>
            </thead>
            <tbody>
              {(reps?.rows ?? []).map((r: any) => (
                <tr key={r.id} className="border-t border-[#ecedec]">
                  <td className="p-2">{new Date(r.created_at).toLocaleString()}</td>
                  <td className="p-2">{r.username}</td>
                  <td className="p-2">{r.product}</td>
                  <td className="p-2 font-mono text-xs">{r.old_inventory_id.slice(0, 8)}</td>
                  <td className="p-2 font-mono text-xs">{r.new_inventory_id.slice(0, 8)}</td>
                  <td className="p-2 text-xs text-[#6b7280]">{r.reason ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <AdminPagination
          page={repsPage}
          total={reps?.total ?? (reps?.rows?.length ?? 0)}
          pageSize={reps?.pageSize ?? 20}
          onPage={setRepsPage}
        />
      </div>
    </div>
  );
}

// SupportAdmin extracted to ./SupportAdminPanel.tsx

function AlertsAndBroadcast() {
  const { data, err } = useApi("alerts");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [username, setUsername] = useState("");
  const { run, el } = useFlash();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-white">Alerts &amp; Customer Notifications</h1>
      <div className={`${card} space-y-3`}>
        <h2 className="font-semibold">Send Customer Notification</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <input className={inp} placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input
            className={inp}
            placeholder="Target username (leave empty to notify all)"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <textarea
            className={`${inp} sm:col-span-2`}
            rows={2}
            placeholder="Notification message"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>
        <button
          className={btn}
          onClick={() =>
            run(async () => {
              await api("notifications/broadcast", { title, body, username });
              setTitle("");
              setBody("");
              setUsername("");
              return "Notification sent";
            })
          }
        >
          Send Notification
        </button>
        {el}
      </div>

      <div className={`${card} space-y-2`}>
        <h2 className="mb-2 font-semibold">System &amp; Stock Alerts</h2>
        {err && <p className="text-red-600">{err}</p>}
        {(data?.rows ?? []).map((a: any) => (
          <p key={a.id} className="border-t border-[#ecedec] pt-2 text-sm first:border-0 first:pt-0">
            <strong className="text-[#2d79f3]">{a.title}:</strong> {a.body}{" "}
            <span className="text-xs text-[#6b7280]">{new Date(a.created_at).toLocaleString()}</span>
          </p>
        ))}
        {data && !data.rows.length && <p className="text-sm text-[#6b7280]">No alerts yet.</p>}
      </div>
    </div>
  );
}

function SettingsAndLogs({
  activeTheme,
  onSelectTheme,
}: {
  activeTheme: SiteTheme;
  onSelectTheme: (t: SiteTheme) => Promise<void>;
}) {
  const { data: sData, load } = useApi("settings");
  const { data: logs } = useApi("audit");
  const [f, setF] = useState<any | null>(null);
  const { run, el } = useFlash();

  useEffect(() => {
    if (sData?.settings && !f) setF(sData.settings);
  }, [sData, f]);

  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-white">Website Settings &amp; Audit Logs</h1>
        <a href="/api/admin/backup" className={`${btn} inline-flex items-center gap-2`}>
          <Download className="h-4 w-4" /> Download DB Backup
        </a>
      </div>

      {el}

      <AdminSecurityPanel api={api} inp={inp} card={card} btn={btn} ghost={ghost} />

      {f && (
        <div className={`${card} space-y-4`}>
          <h2 className="font-semibold">Website Configuration (Owner only)</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-[#6b7280]">
              Website Name
              <input
                className={`${inp} mt-1 w-full`}
                value={f.site_name}
                onChange={(e) => set("site_name", e.target.value)}
              />
            </label>
            <label className="text-xs text-[#6b7280]">
              Support Email
              <input
                className={`${inp} mt-1 w-full`}
                value={f.support_email}
                onChange={(e) => set("support_email", e.target.value)}
              />
            </label>
            <div className="sm:col-span-2">
              <span className="text-xs text-[#6b7280]">Website Logo</span>
              <div className="mt-1 flex gap-2">
                <input
                  className={`${inp} flex-1`}
                  value={f.logo_url ?? ""}
                  onChange={(e) => set("logo_url", e.target.value)}
                  placeholder="Logo URL or upload"
                />
                <label className={`${ghost} cursor-pointer text-xs`}>
                  Upload
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) run(async () => { set("logo_url", await uploadImage(file)); return "Logo uploaded"; });
                    }}
                  />
                </label>
              </div>
            </div>
            <label className="text-xs text-[#6b7280] sm:col-span-2">
              Description
              <input
                className={`${inp} mt-1 w-full`}
                value={f.description}
                onChange={(e) => set("description", e.target.value)}
              />
            </label>
            <label className="text-xs text-[#6b7280] sm:col-span-2">
              Homepage Announcement Banner
              <input
                className={`${inp} mt-1 w-full`}
                value={f.banner_text ?? ""}
                onChange={(e) => set("banner_text", e.target.value)}
              />
            </label>
            {(
              [
                ["bg_color", "Background Color"],
                ["secondary_color", "Secondary Color"],
                ["card_color", "Card Color"],
                ["accent_color", "Accent Color"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between rounded-[10px] border-[1.5px] border-[#ecedec] bg-[#f8f9fa] px-3 py-2 text-xs">
                <span>{label}</span>
                <input type="color" value={f[key]} onChange={(e) => set(key, e.target.value)} />
              </label>
            ))}
            <div className="sm:col-span-2 rounded-[14px] border border-[#ecedec] bg-[#f8f9fa] p-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#151717]">
                  <Palette className="h-3.5 w-3.5 text-[#2d79f3]" />
                  Site-Wide Theme Preset (applies across Landing, Auth, Dashboard &amp; Admin)
                </span>
                <span className="text-[11px] uppercase tracking-wider text-[#6b7280]">Active: {activeTheme}</span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {(["aura", "onyx", "sellearn", "halftone", "prime", "classic"] as SiteTheme[]).map((tid) => {
                  const preset = THEME_PRESETS[tid];
                  const selected = activeTheme === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => run(async () => {
                        await onSelectTheme(tid);
                        set("theme", tid);
                        return `${preset.label} theme applied across the entire site`;
                      })}
                      className={`rounded-[12px] border p-3 text-left transition ${
                        selected
                          ? "border-[#2d79f3] bg-white shadow-sm ring-1 ring-[#2d79f3]/30"
                          : "border-[#ecedec] bg-white/70 hover:border-[#2d79f3]/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#151717]">
                          <span
                            className="inline-block h-3 w-3 rounded-full border border-black/15"
                            style={{
                              backgroundColor: preset.swatch,
                              boxShadow: ["aura", "sellearn", "prime"].includes(tid)
                                ? `0 0 10px ${preset.swatch}`
                                : undefined,
                            }}
                          />
                          {preset.label}
                        </span>
                        <span className="font-mono text-[10px] text-[#6b7280]">{preset.hexLabel}</span>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-[#6b7280]">{preset.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="text-xs text-[#6b7280] sm:col-span-2">
              Terms &amp; Conditions
              <textarea
                rows={3}
                className={`${inp} mt-1 w-full`}
                value={f.terms_text}
                onChange={(e) => set("terms_text", e.target.value)}
              />
            </label>
            <label className="text-xs text-[#6b7280] sm:col-span-2">
              Privacy Policy
              <textarea
                rows={3}
                className={`${inp} mt-1 w-full`}
                value={f.privacy_text}
                onChange={(e) => set("privacy_text", e.target.value)}
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-[#2d79f3]"
                checked={Boolean(f.maintenance_mode)}
                onChange={(e) => set("maintenance_mode", e.target.checked)}
              />
              Enable Maintenance Mode
            </label>
            <button
              className={btn}
              onClick={() =>
                run(async () => {
                  await api("settings", { ...f, theme: activeTheme });
                  load();
                  return "Website settings saved";
                })
              }
            >
              Save Settings
            </button>
          </div>
        </div>
      )}

      <div className={`${card} overflow-x-auto`}>
        <h2 className="mb-3 font-semibold">Admin Activity Audit Log</h2>
        <table className="w-full text-left text-xs">
          <thead className="uppercase text-[#6b7280]">
            <tr>
              <th className="p-2">Time</th>
              <th className="p-2">Admin</th>
              <th className="p-2">Action</th>
              <th className="p-2">IP</th>
              <th className="p-2">Details</th>
            </tr>
          </thead>
          <tbody>
            {(logs?.rows ?? []).slice(0, 10).map((l: any) => (
              <tr key={l.id} className="border-t border-[#ecedec]">
                <td className="p-2">{new Date(l.created_at).toLocaleString()}</td>
                <td className="p-2">{l.admin_email ?? "system"}</td>
                <td className="p-2 font-mono text-[#2d79f3]">{l.action}</td>
                <td className="p-2">{l.ip ?? "local"}</td>
                <td className="max-w-xs truncate p-2 text-[#6b7280]">{JSON.stringify(l.meta)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "products", label: "Products", icon: ShoppingBag },
  { id: "stock", label: "Stock", icon: Boxes },
  { id: "keys", label: "Keys", icon: KeyRound },
  { id: "customers", label: "Customers", icon: Users },
  { id: "orders", label: "Orders", icon: ReceiptText },
  { id: "support", label: "Support", icon: LifeBuoy },
  { id: "alerts", label: "Alerts", icon: Bell },
  { id: "discord", label: "Discord Poster", icon: Megaphone },
  { id: "discord_tickets", label: "Discord Tickets", icon: Ticket },
  { id: "discord_purge", label: "Auto Purge", icon: Flame },
  { id: "giveaways", label: "Giveaways", icon: Gift },
  { id: "nftoken", label: "NFToken Generator", icon: Tv },
  { id: "settings", label: "Settings", icon: Settings },
] as const;

export default function AdminApp({
  email,
  role,
  siteName,
  initialTheme = "classic",
}: {
  email: string;
  role: string;
  siteName: string;
  initialTheme?: SiteTheme;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("overview");
  const [mobileNav, setMobileNav] = useState(false);
  const [siteTheme, setSiteTheme] = useState<SiteTheme>(() => normalizeSiteTheme(initialTheme));
  const [themeBusy, setThemeBusy] = useState(false);
  const [themeNote, setThemeNote] = useState("");
  const [classicColors, setClassicColors] = useState<{
    bg_color: string;
    secondary_color: string;
    card_color: string;
    accent_color: string;
  } | null>(null);

  useEffect(() => {
    api("settings")
      .then((d) => {
        if (d?.settings) {
          setClassicColors({
            bg_color: d.settings.bg_color,
            secondary_color: d.settings.secondary_color,
            card_color: d.settings.card_color,
            accent_color: d.settings.accent_color,
          });
          if (d.settings.theme) {
            setSiteTheme(normalizeSiteTheme(d.settings.theme));
          }
        }
      })
      .catch(() => {});
  }, []);

  const applyDocumentTheme = useCallback(
    (next: SiteTheme) => {
      if (typeof document === "undefined") return;
      const root = document.documentElement;
      root.classList.remove(
        "site-theme-classic",
        "site-theme-aura",
        "site-theme-onyx",
        "site-theme-sellearn",
        "site-theme-halftone",
        "site-theme-prime"
      );
      root.classList.add(`site-theme-${next}`);
      root.setAttribute("data-site-theme", next);
      const colors = resolveThemeColors({
        theme: next,
        bg_color: classicColors?.bg_color ?? "#071B10",
        secondary_color: classicColors?.secondary_color ?? "#102719",
        card_color: classicColors?.card_color ?? "#153522",
        accent_color: classicColors?.accent_color ?? "#65D99A",
      });
      root.style.setProperty("--vault-bg", colors.bg_color);
      root.style.setProperty("--vault-secondary", colors.secondary_color);
      root.style.setProperty("--vault-card", colors.card_color);
      root.style.setProperty("--vault-accent", colors.accent_color);
      root.style.setProperty("--vault-link", colors.link_color);
    },
    [classicColors]
  );

  const handleSelectTheme = useCallback(
    async (next: SiteTheme) => {
      const prev = siteTheme;
      setSiteTheme(next);
      applyDocumentTheme(next);
      setThemeBusy(true);
      setThemeNote("");
      try {
        await api("theme", { theme: next });
        setThemeNote(`${THEME_PRESETS[next].label} applied site-wide ✓`);
        router.refresh();
      } catch (e: unknown) {
        setSiteTheme(prev);
        applyDocumentTheme(prev);
        setThemeNote((e as Error)?.message || "Theme update failed");
      } finally {
        setThemeBusy(false);
      }
    },
    [applyDocumentTheme, router, siteTheme]
  );

  const themePicker = (
    <div className="mb-3 rounded-[12px] border border-white/10 bg-white/[0.04] p-2.5">
      <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.12em] text-[#a1a1aa]">
        <span className="inline-flex items-center gap-1">
          <Sparkles className="h-3 w-3 text-[#f472b6]" />
          Site Theme
        </span>
        {themeBusy ? <span>Saving…</span> : themeNote ? <span className="text-emerald-300">Live</span> : null}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {(["aura", "onyx", "sellearn", "halftone", "prime", "classic"] as SiteTheme[]).map((tid) => {
          const preset = THEME_PRESETS[tid];
          const active = siteTheme === tid;
          return (
            <button
              key={tid}
              type="button"
              disabled={themeBusy}
              onClick={() => handleSelectTheme(tid)}
              title={`${preset.label} (${preset.hexLabel}) — ${preset.description}`}
              className={`flex items-center justify-center gap-1.5 rounded-[8px] border px-1.5 py-1.5 text-[10.5px] font-semibold transition ${
                active
                  ? "border-white/50 bg-white/15 text-white shadow-sm"
                  : "border-white/10 bg-transparent text-[#a1a1aa] hover:border-white/25 hover:text-white"
              }`}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  backgroundColor: preset.swatch,
                  boxShadow: ["aura", "sellearn", "prime"].includes(tid) ? `0 0 8px ${preset.swatch}` : undefined,
                }}
              />
              <span className="truncate">{preset.label}</span>
            </button>
          );
        })}
      </div>
      {themeNote && <p className="mt-1.5 truncate text-[10.5px] text-zinc-300">{themeNote}</p>}
    </div>
  );

  const navItems = (onPick?: () => void) => (
    <div className="space-y-1">
      {TABS.map((t) => {
        const Icon = t.icon;
        const active = tab === t.id;
        return (
          <button
            key={t.id}
            onClick={() => {
              setTab(t.id);
              onPick?.();
            }}
            className={`flex w-full items-center gap-3 rounded-[10px] px-3.5 py-2.5 text-left text-sm transition ${
              active
                ? "kg-admin-nav-active bg-white font-semibold text-[#151717] shadow-sm"
                : "text-[#a1a1aa] hover:bg-white/10 hover:text-white"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{t.label}</span>
          </button>
        );
      })}
    </div>
  );

  async function logout() {
    await api("logout", {});
    router.push("/admin/login");
    router.refresh();
  }

  return (
    <div className="kg-admin-shell min-h-screen bg-[#202020] text-[#151717] md:flex">
      <aside className="kg-admin-sidebar hidden w-60 shrink-0 flex-col border-r border-white/10 bg-[#151717] p-4 md:flex">
        <p className="mb-5 px-2 text-lg font-bold text-white">{siteName} Admin</p>
        {navItems()}
        <div className="mt-auto border-t border-white/10 pt-4 text-xs text-[#a1a1aa]">
          {themePicker}
          <p className="truncate font-medium text-white">{email}</p>
          <p className="capitalize">Role: {role}</p>
          <button onClick={logout} className="mt-2 inline-flex items-center gap-1.5 hover:text-white">
            <LogOut className="h-3.5 w-3.5" /> Log out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="kg-admin-header flex items-center justify-between border-b border-white/10 bg-[#151717] px-4 py-3 text-white md:hidden">
          <button onClick={() => setMobileNav(true)} className="rounded-lg border border-white/15 p-2">
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-bold text-white">{siteName} Admin</span>
          <button onClick={logout} className="text-xs text-[#a1a1aa]">
            Log out
          </button>
        </header>

        {mobileNav && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div className="fixed inset-0 bg-black/70" onClick={() => setMobileNav(false)} />
            <div className="kg-admin-drawer relative z-10 flex w-64 flex-col bg-[#151717] p-4 text-white">
              <div className="mb-4 flex items-center justify-between">
                <span className="font-bold text-white">{siteName} Admin</span>
                <button onClick={() => setMobileNav(false)}>
                  <X className="h-5 w-5" />
                </button>
              </div>
              {navItems(() => setMobileNav(false))}
              <div className="mt-auto border-t border-white/10 pt-4">{themePicker}</div>
            </div>
          </div>
        )}

        <main className="kg-admin-main min-w-0 flex-1 p-4 md:p-8">
          {tab === "overview" && <Overview />}
          {tab === "products" && <Products />}
          {tab === "stock" && <Stock />}
          {tab === "keys" && <Keys />}
          {tab === "customers" && <Customers />}
          {tab === "orders" && <OrdersAndReplacements />}
          {tab === "support" && <SupportAdminPanel api={api} adminRole={role} adminEmail={email} />}
          {tab === "alerts" && <AlertsAndBroadcast />}
          {tab === "discord" && (
            <DiscordPosterPanel api={api} uploadImage={uploadImage} inp={inp} card={card} btn={btn} ghost={ghost} />
          )}
          {tab === "discord_tickets" && (
            <DiscordTicketBotPanel api={api} uploadImage={uploadImage} inp={inp} card={card} btn={btn} ghost={ghost} />
          )}
          {tab === "discord_purge" && (
            <DiscordAutoPurgePanel api={api} uploadImage={uploadImage} inp={inp} card={card} btn={btn} ghost={ghost} />
          )}
          {tab === "giveaways" && (
            <GiveawaysAdminPanel api={api} uploadImage={uploadImage} inp={inp} card={card} ghost={ghost} />
          )}
          {tab === "nftoken" && (
            <NfTokenGeneratorPanel api={api} inp={inp} card={card} btn={btn} ghost={ghost} />
          )}
          {tab === "settings" && <SettingsAndLogs activeTheme={siteTheme} onSelectTheme={handleSelectTheme} />}
        </main>
      </div>
    </div>
  );
}
