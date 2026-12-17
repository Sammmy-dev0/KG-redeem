"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { BRAND } from "@/lib/brand";

const LINKS = [["/dashboard", "Home"], ["/dashboard/marketplace", "Marketplace"], ["/dashboard/orders", "Orders"], ["/dashboard/settings", "Settings"]];

export default function Shell({ username, children }: { username: string; children: React.ReactNode }) {
  const path = usePathname(), router = useRouter();
  const [n, setN] = useState<{ items: any[]; unread: number } | null>(null);
  const [show, setShow] = useState(false);
  const load = useCallback(() => fetch("/api/notifications", { cache: "no-store" }).then(r => r.json()).then(setN).catch(() => {}), []);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  async function toggleBell() {
    setShow(s => !s);
    if (!show && n?.unread) { await fetch("/api/notifications", { method: "POST" }); load(); }
  }
  async function logout() { await fetch("/api/auth/logout", { method: "POST" }); router.push("/login"); }

  return (
    <div className="min-h-screen bg-[#071B10] text-[#F5F7F5]">
      <header className="relative mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-4">
        <span className="text-xl font-semibold text-[#65D99A]">{BRAND}</span>
        <nav className="order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {LINKS.map(([href, label]) => (
            <Link key={href} href={href} className={`rounded-lg px-3 py-1.5 text-sm transition ${path === href ? "bg-[#153522] text-[#65D99A]" : "text-[#A5B5A9] hover:text-white"}`}>{label}</Link>))}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-sm text-[#A5B5A9]">
          <button onClick={toggleBell} aria-label="Notifications" className="relative rounded-lg border border-white/15 px-3 py-1.5 transition hover:bg-white/5">
            Notifications{!!n?.unread && <span className="ml-2 rounded-full bg-[#65D99A] px-1.5 text-xs font-medium text-[#071B10]">{n.unread}</span>}
          </button>
          <span className="hidden sm:inline">{username}</span>
          <button onClick={logout} className="rounded-lg border border-white/15 px-3 py-1.5 transition hover:bg-white/5">Log out</button>
        </div>
        {show && (
          <div className="absolute right-4 top-full z-20 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/10 bg-[#102719] p-2 shadow-2xl">
            {n?.items.length ? n.items.map(i => (
              <div key={i.id} className="rounded-xl px-3 py-2 text-sm"><p className="font-medium">{i.title}</p><p className="text-[#A5B5A9]">{i.body}</p>
                <p className="text-xs text-[#A5B5A9]/70">{new Date(i.created_at).toLocaleString()}</p></div>)) : <p className="px-3 py-4 text-sm text-[#A5B5A9]">No notifications yet.</p>}
          </div>)}
      </header>
      {children}
    </div>
  );
}
