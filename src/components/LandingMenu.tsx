"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ShieldCheck, LogIn, UserPlus, FileText } from "lucide-react";

type CustomLink = {
  page_key: string;
  title: string;
  slug: string;
};

export default function LandingMenu({ customLinks = [] }: { customLinks?: CustomLink[] }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside, { passive: true });
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const itemTransition = (delayMs: number) => ({
    transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
    transitionDelay: open ? `${delayMs}ms` : "0ms",
  });

  const navItemBase =
    "flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--vault-accent)]/60";

  return (
    <div ref={rootRef} className="relative z-40">
      <button
        type="button"
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={open}
        aria-controls="landing-nav-menu"
        onClick={() => setOpen((prev) => !prev)}
        className="group flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-[var(--vault-card)]/75 text-[#F5F7F5] shadow-lg shadow-black/25 backdrop-blur transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--vault-accent)]/50 hover:bg-[var(--vault-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--vault-accent)]/60 active:scale-95"
      >
        <span className="flex w-5 flex-col items-center justify-center gap-[5px]" aria-hidden="true">
          <span
            className={`h-[2px] w-5 rounded-full bg-current transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              open ? "translate-y-[7px] rotate-45" : ""
            }`}
          />
          <span
            className={`h-[2px] w-5 rounded-full bg-current transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              open ? "scale-x-0 opacity-0" : "opacity-100"
            }`}
          />
          <span
            className={`h-[2px] w-5 rounded-full bg-current transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              open ? "-translate-y-[7px] -rotate-45" : ""
            }`}
          />
        </span>
      </button>

      <div
        id="landing-nav-menu"
        role="menu"
        aria-hidden={!open}
        style={{ transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)" }}
        className={`absolute right-0 top-[calc(100%+10px)] w-64 max-w-[calc(100vw-2rem)] origin-top-right rounded-2xl border border-white/15 bg-[var(--vault-secondary)]/95 p-2 shadow-2xl shadow-black/60 backdrop-blur-xl transition-all duration-200 ${
          open
            ? "visible translate-y-0 scale-100 opacity-100"
            : "pointer-events-none invisible -translate-y-2 scale-95 opacity-0"
        }`}
      >
        <div className="space-y-1">
          <Link
            href="/admin"
            role="menuitem"
            tabIndex={open ? 0 : -1}
            onClick={() => setOpen(false)}
            style={itemTransition(40)}
            className={`${navItemBase} text-[#A5B5A9] hover:bg-white/10 hover:text-white ${
              open ? "translate-x-0 opacity-100" : "translate-x-2 opacity-0"
            }`}
          >
            <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--vault-accent)]" />
            <span>Admin Panel</span>
          </Link>

          <Link
            href="/login"
            role="menuitem"
            tabIndex={open ? 0 : -1}
            onClick={() => setOpen(false)}
            style={itemTransition(80)}
            className={`${navItemBase} text-[#F5F7F5] hover:bg-white/10 ${
              open ? "translate-x-0 opacity-100" : "translate-x-2 opacity-0"
            }`}
          >
            <LogIn className="h-4 w-4 shrink-0 text-[var(--vault-accent)]" />
            <span>Log In</span>
          </Link>

          <Link
            href="/signup"
            role="menuitem"
            tabIndex={open ? 0 : -1}
            onClick={() => setOpen(false)}
            style={itemTransition(120)}
            className={`${navItemBase} bg-[var(--vault-accent)] font-semibold text-[#071B10] shadow-md shadow-black/25 hover:brightness-110 ${
              open ? "translate-x-0 opacity-100" : "translate-x-2 opacity-0"
            }`}
          >
            <UserPlus className="h-4 w-4 shrink-0" />
            <span>Sign Up</span>
          </Link>

          {customLinks.length > 0 && (
            <div className="mt-1.5 border-t border-white/10 pt-1.5">
              {customLinks.map((c, idx) => (
                <Link
                  key={c.page_key}
                  href={c.slug}
                  role="menuitem"
                  tabIndex={open ? 0 : -1}
                  onClick={() => setOpen(false)}
                  style={itemTransition(150 + idx * 30)}
                  className={`${navItemBase} text-[#A5B5A9] hover:bg-white/10 hover:text-white ${
                    open ? "translate-x-0 opacity-100" : "translate-x-2 opacity-0"
                  }`}
                >
                  <FileText className="h-4 w-4 shrink-0 text-[var(--vault-accent)]" />
                  <span className="truncate">{c.title}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
