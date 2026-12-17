"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BRAND } from "@/lib/brand";

type Item = { id: string; name: string; description: string | null; logo_url: string | null; created_at: string; delivery_status: string; account_status: string | null };
type Open = { item: Item; reveal?: { payload: string; instructions: string | null; remaining: number }; err?: string; note?: string; noteErr?: boolean };

const card = "rounded-3xl border border-white/10 bg-gradient-to-br from-[#153522] to-[#102719] shadow-xl shadow-black/30";
const ACCOUNT: Record<string, string> = { assigned: "Active", disabled: "Disabled", expired: "Expired" };

export default function Dashboard({ username }: { username: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "loading" | "ok" | "err"; msg: string }>({ kind: "idle", msg: "" });
  const [items, setItems] = useState<Item[] | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/inventory", { cache: "no-store" });
    if (r.status === 401) return router.push("/login");
    setItems((await r.json()).items);
  }, [router]);
  useEffect(() => { load(); }, [load]);

  const valid = /^[A-Z0-9]{16}$/.test(code.replace(/-/g, ""));

  async function redeem() {
    setState({ kind: "loading", msg: "" });
    const r = await fetch("/api/redeem", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) { setState({ kind: "ok", msg: `${d.productName} is now in your inventory` }); setCode(""); load(); }
    else setState({ kind: "err", msg: d.error ?? "Something went wrong. Try again." });
  }
  async function paste() {
    try { setCode((await navigator.clipboard.readText()).toUpperCase().trim().slice(0, 24)); setState({ kind: "idle", msg: "" }); }
    catch { setState({ kind: "err", msg: "Clipboard is blocked. Paste with Ctrl+V or Cmd+V instead." }); }
  }
  async function openItem(item: Item) {
    setOpen({ item }); setCopied(false);
    const r = await fetch(`/api/inventory/${item.id}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    setOpen({ item, ...(r.ok ? { reveal: d } : { err: d.error ?? "Could not load this delivery." }) });
  }
  async function replaceAccount() {
    if (!open || !confirm("Get a different account? Your current one will be retired.")) return;
    const r = await fetch(`/api/inventory/${open.item.id}/replace`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setOpen({ ...open, note: d.error ?? "Something went wrong. Try again.", noteErr: true });
    await openItem(open.item);
    setOpen(o => o && { ...o, note: "Done. Your new account is shown above." });
    load();
  }
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  return (
    <div>
      <style>{`@keyframes pop{0%{transform:scale(.5);opacity:0}70%{transform:scale(1.12)}100%{transform:scale(1);opacity:1}}.pop{animation:pop .5s ease-out}@media(prefers-reduced-motion:reduce){.pop{animation:none}}`}</style>

      <main className="mx-auto max-w-5xl space-y-14 px-4 pb-20">
        <section className="pt-6 text-center">
          <h1 className="text-5xl font-semibold tracking-tight sm:text-6xl">Your Key. Your Access.</h1>
          <p className="mx-auto mt-4 max-w-xl text-[#A5B5A9]">Redeem your activation key and access your digital products in seconds.</p>

          <div className={`${card} mx-auto mt-10 max-w-2xl p-6 text-left sm:p-8`}>
            {state.kind === "ok" ? (
              <div className="py-6 text-center">
                <div className="pop mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#65D99A] text-3xl text-[#071B10]">✓</div>
                <p className="mt-4 text-lg font-medium">Redemption successful</p>
                <p className="text-sm text-[#A5B5A9]">{state.msg}</p>
                <div className="mt-5 flex justify-center gap-3">
                  <button className="rounded-xl bg-[#65D99A] px-5 py-2.5 font-medium text-[#071B10]" onClick={() => document.getElementById("inventory")?.scrollIntoView({ behavior: "smooth" })}>View My Inventory</button>
                  <button className="rounded-xl border border-white/15 px-5 py-2.5" onClick={() => setState({ kind: "idle", msg: "" })}>Redeem another</button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#071B10] px-4 py-3 focus-within:border-[#65D99A] focus-within:ring-2 focus-within:ring-[#65D99A]/30">
                  <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#65D99A" strokeWidth="2" strokeLinecap="round"><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 7l3 3M14 9l2 2" /></svg>
                  <input aria-label="Redeem key" value={code} placeholder="XXXX-XXXX-XXXX-XXXX" spellCheck={false} autoComplete="off"
                    onChange={e => { setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24)); setState({ kind: "idle", msg: "" }); }}
                    onKeyDown={e => e.key === "Enter" && valid && redeem()}
                    className="min-w-0 flex-1 bg-transparent font-mono text-lg tracking-widest outline-none placeholder:text-[#A5B5A9]/40" />
                  {code && <button aria-label="Clear" onClick={() => { setCode(""); setState({ kind: "idle", msg: "" }); }} className="text-[#A5B5A9] hover:text-white">✕</button>}
                </div>
                <p className={`mt-2 flex items-center gap-2 text-sm ${valid ? "text-[#65D99A]" : "text-[#A5B5A9]"}`}>
                  <span className={`h-2 w-2 rounded-full ${valid ? "bg-[#65D99A]" : "bg-[#A5B5A9]/50"}`} />
                  {valid ? "Format looks good" : `${code.replace(/-/g, "").length}/16 characters`}
                </p>
                {state.kind === "err" && <p role="alert" className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">{state.msg}</p>}
                <div className="mt-5 flex flex-wrap gap-3">
                  <button onClick={paste} className="rounded-xl border border-white/15 px-5 py-3 transition hover:bg-white/5">Paste</button>
                  <button onClick={redeem} disabled={!valid || state.kind === "loading"}
                    className="flex-1 rounded-xl bg-[#65D99A] px-5 py-3 font-medium text-[#071B10] transition hover:brightness-110 active:scale-[.98] disabled:opacity-50">
                    {state.kind === "loading" ? "Checking your key…" : "Redeem"}
                  </button>
                </div>
                <p className="mt-4 text-xs text-[#A5B5A9]">Keys have 16 letters and numbers. Dashes and spaces are optional. Your product is delivered to My Inventory right after you redeem.</p>
              </>
            )}
          </div>
          <button onClick={() => document.getElementById("inventory")?.scrollIntoView({ behavior: "smooth" })} className="mt-6 rounded-xl border border-white/15 px-5 py-3 transition hover:bg-white/5">View My Inventory</button>
        </section>

        <section id="inventory">
          <h2 className="mb-5 text-2xl font-semibold">My Inventory</h2>
          {items === null ? (
            <div className="grid gap-4 sm:grid-cols-2">{[0, 1].map(i => <div key={i} className="h-40 animate-pulse rounded-3xl bg-[#153522]/60" />)}</div>
          ) : items.length === 0 ? (
            <p className={`${card} p-8 text-center text-[#A5B5A9]`}>Nothing here yet. Redeem a key above and your product appears here.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {items.map(it => (
                <button key={it.id} onClick={() => openItem(it)} className={`${card} p-5 text-left transition hover:-translate-y-0.5 hover:border-[#65D99A]/50`}>
                  <div className="flex items-center gap-4">
                    {it.logo_url ? <img src={it.logo_url} alt="" className="h-12 w-12 rounded-xl object-cover" />
                      : <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#65D99A]/15 text-xl font-semibold text-[#65D99A]">{it.name[0]}</div>}
                    <div className="min-w-0"><p className="truncate font-medium">{it.name}</p><p className="truncate text-sm text-[#A5B5A9]">{it.description}</p></div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full bg-[#65D99A]/15 px-2.5 py-1 capitalize text-[#65D99A]">{it.delivery_status}</span>
                    <span className="rounded-full bg-white/10 px-2.5 py-1">{ACCOUNT[it.account_status ?? ""] ?? "Unknown"}</span>
                    <span className="ml-auto text-[#A5B5A9]">Redeemed {new Date(it.created_at).toLocaleDateString()}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </main>

      {open && (
        <div role="dialog" aria-modal className="fixed inset-0 z-10 flex items-end justify-center bg-black/70 p-4 sm:items-center" onClick={() => setOpen(null)}>
          <div className={`${card} pop w-full max-w-lg p-6`} onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between"><h3 className="text-xl font-semibold">{open.item.name}</h3>
              <button aria-label="Close" onClick={() => setOpen(null)} className="text-[#A5B5A9] hover:text-white">✕</button></div>
            {open.err ? <p className="mt-4 text-red-300">{open.err}</p> : !open.reveal ? <div className="mt-4 h-24 animate-pulse rounded-xl bg-[#071B10]" /> : (
              <div className="mt-4 space-y-4">
                <div><p className="mb-1.5 text-sm text-[#A5B5A9]">Your license or access details</p>
                  <div className="flex items-center gap-2 rounded-xl bg-[#071B10] p-3">
                    <code className="min-w-0 flex-1 select-all whitespace-pre-wrap break-all font-mono">{open.reveal.payload}</code>
                    <button className="rounded-lg border border-white/15 px-3 py-1.5 text-sm"
                      onClick={async () => { await navigator.clipboard.writeText(open.reveal!.payload).catch(() => {}); setCopied(true); }}>{copied ? "Copied" : "Copy"}</button>
                  </div></div>
                {open.reveal.instructions && <div><p className="mb-1 text-sm text-[#A5B5A9]">Instructions</p><p className="text-sm">{open.reveal.instructions}</p></div>}
                <p className="text-xs text-[#A5B5A9]">Keep these details private. Anyone with them can use your product.</p>
                <div className="border-t border-white/10 pt-4">
                  <button onClick={replaceAccount} disabled={open.reveal.remaining < 1} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm transition hover:bg-white/5 disabled:opacity-50">Get Different Account</button>
                  <p className="mt-2 text-xs text-[#A5B5A9]">{open.reveal.remaining} of 7 account changes left in the last 24 hours. Use this if your account stops working.</p>
                  {open.note && <p role="status" className={`mt-2 text-sm ${open.noteErr ? "text-red-300" : "text-[#65D99A]"}`}>{open.note}</p>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
