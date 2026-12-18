"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ShieldCheck, LogIn, UserPlus, FileText } from "lucide-react";

type CustomLink = {
  page_key: string;
  title: string;
  slug: string;
};

export default function LandingMenu({
  customLinks = [],
  showAdmin = true,
}: {
  customLinks?: CustomLink[];
  showAdmin?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string>("signup");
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

  const itemMotion = (delayMs: number) => ({
    transitionDelay: open ? `${delayMs}ms` : "0ms",
  });

  return (
    <div ref={rootRef} className="relative z-40">
      <button
        type="button"
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={open}
        aria-controls="landing-nav-menu"
        onClick={() => setOpen((prev) => !prev)}
        className="group flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-[var(--vault-card)]/80 text-[#F5F7F5] shadow-lg shadow-black/25 backdrop-blur transition-all duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--vault-accent)]/60 hover:bg-[var(--vault-card)] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_rgba(46,125,239,0.38)] active:scale-95"
      >
        <span className="flex w-5 flex-col items-center justify-center gap-[5px]" aria-hidden="true">
          <span
            className={`h-[2px] w-5 rounded-full bg-current transition-all duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              open ? "translate-y-[7px] rotate-45" : ""
            }`}
          />
          <span
            className={`h-[2px] w-5 rounded-full bg-current transition-all duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              open ? "scale-x-0 opacity-0" : "opacity-100"
            }`}
          />
          <span
            className={`h-[2px] w-5 rounded-full bg-current transition-all duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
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
        className={`cir-tabs absolute right-0 top-[calc(100%+10px)] w-60 max-w-[calc(100vw-2rem)] origin-top-right backdrop-blur-xl transition-all duration-[220ms] ${
          open
            ? "visible translate-y-0 scale-100 opacity-100"
            : "pointer-events-none invisible -translate-y-2 scale-95 opacity-0"
        }`}
      >
        {showAdmin && (
          <>
            <input
              type="radio"
              name="cir-nav-tab"
              checked={selected === "admin"}
              onChange={() => setSelected("admin")}
              className="cir-tabs__r"
              tabIndex={-1}
              aria-hidden="true"
            />
            <Link
              href="/admin"
              role="menuitem"
              tabIndex={open ? 0 : -1}
              onMouseEnter={() => setSelected("admin")}
              onClick={() => {
                setSelected("admin");
                setOpen(false);
              }}
              style={itemMotion(35)}
              className={`cir-tabs__t ${open ? "translate-x-0 opacity-100" : "translate-x-2 opacity-0"}`}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Admin Panel</span>
            </Link>
          </>
        )}

        <input
          type="radio"
          name="cir-nav-tab"
          checked={selected === "login"}
          onChange={() => setSelected("login")}
          className="cir-tabs__r"
          tabIndex={-1}
          aria-hidden="true"
        />
        <Link
          href="/login"
          role="menuitem"
          tabIndex={open ? 0 : -1}
          onMouseEnter={() => setSelected("login")}
          onClick={() => {
            setSelected("login");
            setOpen(false);
          }}
          style={itemMotion(70)}
          className={`cir-tabs__t ${open ? "translate-x-0 opacity-100" : "translate-x-2 opacity-0"}`}
        >
          <LogIn className="h-4 w-4 shrink-0" />
          <span>Log In</span>
        </Link>

        <input
          type="radio"
          name="cir-nav-tab"
          checked={selected === "signup"}
          onChange={() => setSelected("signup")}
          className="cir-tabs__r"
          tabIndex={-1}
          aria-hidden="true"
        />
        <Link
          href="/signup"
          role="menuitem"
          tabIndex={open ? 0 : -1}
          onMouseEnter={() => setSelected("signup")}
          onClick={() => {
            setSelected("signup");
            setOpen(false);
          }}
          style={itemMotion(105)}
          className={`cir-tabs__t ${open ? "translate-x-0 opacity-100" : "translate-x-2 opacity-0"}`}
        >
          <UserPlus className="h-4 w-4 shrink-0" />
          <span>Sign Up</span>
        </Link>

        {customLinks.map((c, idx) => (
          <div key={c.page_key} className="contents">
            <input
              type="radio"
              name="cir-nav-tab"
              checked={selected === c.page_key}
              onChange={() => setSelected(c.page_key)}
              className="cir-tabs__r"
              tabIndex={-1}
              aria-hidden="true"
            />
            <Link
              href={c.slug}
              role="menuitem"
              tabIndex={open ? 0 : -1}
              onMouseEnter={() => setSelected(c.page_key)}
              onClick={() => {
                setSelected(c.page_key);
                setOpen(false);
              }}
              style={itemMotion(135 + idx * 30)}
              className={`cir-tabs__t ${open ? "translate-x-0 opacity-100" : "translate-x-2 opacity-0"}`}
            >
              <FileText className="h-4 w-4 shrink-0" />
              <span className="truncate">{c.title}</span>
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
