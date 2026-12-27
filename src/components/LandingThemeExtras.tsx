"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowUpRight, Award, Sparkles } from "lucide-react";

/**
 * Interactive Halftone Hero Stage:
 * Renders the store name in living halftone ink dots + a cursor-reactive 3D halftone sphere.
 */
export function HalftoneHeroStage({ siteName }: { siteName: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef({ x: 0.5, y: 0.5, targetX: 0.5, targetY: 0.5, active: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let width = 520;
    let height = 380;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Precompute 3D fibonacci sphere points (260 crisp halftone dots for fast 60fps rendering)
    const POINT_COUNT = 260;
    const spherePoints: Array<{ x: number; y: number; z: number }> = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < POINT_COUNT; i++) {
      const y = 1 - (i / (POINT_COUNT - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      spherePoints.push({
        x: Math.cos(theta) * r,
        y,
        z: Math.sin(theta) * r,
      });
    }

    // Offscreen layers for static background dots & resting title dots
    const titleDots: Array<{ x: number; y: number; weight: number }> = [];
    let bgCanvas: HTMLCanvasElement | null = null;
    let titleCanvas: HTMLCanvasElement | null = null;

    const buildStaticLayers = () => {
      bgCanvas = document.createElement("canvas");
      bgCanvas.width = width * dpr;
      bgCanvas.height = height * dpr;
      const bctx = bgCanvas.getContext("2d");
      if (bctx) {
        bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        bctx.fillStyle = "rgba(255, 255, 255, 0.055)";
        const bgGap = 20;
        bctx.beginPath();
        for (let gy = 10; gy < height; gy += bgGap) {
          for (let gx = 10; gx < width; gx += bgGap) {
            bctx.moveTo(gx + 0.9, gy);
            bctx.arc(gx, gy, 0.9, 0, Math.PI * 2);
          }
        }
        bctx.fill();
      }

      titleDots.length = 0;
      const label = (siteName || "KG KEYS").toUpperCase();
      const off = document.createElement("canvas");
      off.width = width;
      off.height = 96;
      const octx = off.getContext("2d");
      if (!octx) return;
      const fontSize = Math.max(24, Math.min(46, Math.floor((width - 40) / Math.max(5, label.length * 0.68))));
      octx.clearRect(0, 0, off.width, off.height);
      octx.fillStyle = "#ffffff";
      octx.font = `900 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      octx.textAlign = "center";
      octx.textBaseline = "middle";
      octx.fillText(label, off.width / 2, off.height / 2);

      const data = octx.getImageData(0, 0, off.width, off.height).data;
      const step = 6;
      for (let py = 2; py < off.height; py += step) {
        for (let px = 2; px < off.width; px += step) {
          const alpha = data[(py * off.width + px) * 4 + 3];
          if (alpha > 85) {
            titleDots.push({ x: px, y: py + 12, weight: alpha / 255 });
          }
        }
      }

      titleCanvas = document.createElement("canvas");
      titleCanvas.width = width * dpr;
      titleCanvas.height = 120 * dpr;
      const tctx = titleCanvas.getContext("2d");
      if (tctx) {
        tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        tctx.fillStyle = "rgba(244, 244, 245, 0.88)";
        tctx.beginPath();
        for (const dot of titleDots) {
          const radius = 1.65 * dot.weight;
          tctx.moveTo(dot.x + radius, dot.y);
          tctx.arc(dot.x, dot.y, radius, 0, Math.PI * 2);
        }
        tctx.fill();
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(280, Math.round(rect.width || 480));
      height = Math.max(300, Math.round(rect.height || 360));
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildStaticLayers();
    };

    resize();
    window.addEventListener("resize", resize);

    let rotY = 0;
    let rotX = 0.22;
    let lastDraw = 0;
    let visible = true;

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              visible = Boolean(entries[0]?.isIntersecting);
            },
            { threshold: 0.05 }
          )
        : null;
    if (io) io.observe(canvas);

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      if (!visible || document.hidden) return;

      const p = pointerRef.current;
      const minInterval = p.active ? 16 : 33;
      if (now - lastDraw < minInterval) return;
      lastDraw = now;

      p.x += (p.targetX - p.x) * 0.1;
      p.y += (p.targetY - p.y) * 0.1;

      const t = now * 0.0005;
      rotY = t + (p.x - 0.5) * 1.9;
      rotX = 0.22 + (p.y - 0.5) * 1.3;

      ctx.clearRect(0, 0, width, height);

      if (bgCanvas) {
        ctx.drawImage(bgCanvas, 0, 0, width, height);
      }

      // Halftone store name: cached layer unless cursor is actively near header text
      if (!p.active && titleCanvas) {
        ctx.drawImage(titleCanvas, 0, 0, width, 120);
      } else {
        const pxCursor = p.x * width;
        const pyCursor = p.y * height;
        for (const dot of titleDots) {
          const dx = dot.x - pxCursor;
          const dy = dot.y - pyCursor;
          const distSq = dx * dx + dy * dy;
          if (distSq < 9025) {
            const dist = Math.sqrt(distSq);
            const ripple = ((95 - dist) / 95) * 1.4;
            const pushX = dist > 0 ? (dx / dist) * ripple * 4 : 0;
            const pushY = dist > 0 ? (dy / dist) * ripple * 4 : 0;
            ctx.fillStyle = "rgba(251, 191, 36, 0.96)";
            ctx.beginPath();
            ctx.arc(dot.x + pushX, dot.y + pushY, 1.65 * dot.weight + ripple * 0.85, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = "rgba(244, 244, 245, 0.88)";
            ctx.beginPath();
            ctx.arc(dot.x, dot.y, 1.65 * dot.weight, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // 3D Halftone sphere centered below title
      const cx = width / 2;
      const cy = height * 0.62;
      const sphereRadius = Math.min(width, height) * 0.29;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      const lx = (p.x - 0.5) * 1.2 + 0.35;
      const ly = (p.y - 0.5) * 1.2 - 0.45;
      const lz = 0.8;
      const lLen = Math.hypot(lx, ly, lz) || 1;
      const nlx = lx / lLen;
      const nly = ly / lLen;
      const nlz = lz / lLen;
      const pxCursor = p.x * width;
      const pyCursor = p.y * height;

      const projected: Array<{ sx: number; sy: number; z: number; light: number; cursorGlow: number }> = [];
      for (const pt of spherePoints) {
        const x1 = pt.x * cosY - pt.z * sinY;
        const z1 = pt.x * sinY + pt.z * cosY;
        const y2 = pt.y * cosX - z1 * sinX;
        const z2 = pt.y * sinX + z1 * cosX;

        const scale = 2.6 / (2.6 - z2 * 0.55);
        const sx = cx + x1 * sphereRadius * scale;
        const sy = cy + y2 * sphereRadius * scale;
        const light = Math.max(0.08, x1 * nlx + y2 * nly + z2 * nlz);
        const cdx = sx - pxCursor;
        const cdy = sy - pyCursor;
        const cDistSq = cdx * cdx + cdy * cdy;
        const cursorGlow = p.active && cDistSq < 14400 ? 1 - Math.sqrt(cDistSq) / 120 : 0;

        projected.push({ sx, sy, z: z2, light, cursorGlow });
      }

      projected.sort((a, b) => a.z - b.z);

      for (const pr of projected) {
        const depthAlpha = pr.z > 0 ? 0.38 + pr.z * 0.62 : 0.14 + (pr.z + 1) * 0.18;
        const dotSize = Math.max(1.05, (1.35 + pr.light * 3.25 + pr.cursorGlow * 1.5) * (pr.z > 0 ? 1 : 0.74));
        const amber = pr.light > 0.45 || pr.cursorGlow > 0.2;
        ctx.fillStyle = amber
          ? `rgba(251, 191, 36, ${Math.min(0.98, depthAlpha * (0.55 + pr.light * 0.55))})`
          : `rgba(228, 228, 231, ${Math.min(0.85, depthAlpha * 0.75)})`;
        ctx.beginPath();
        ctx.arc(pr.sx, pr.sy, dotSize, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      io?.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [siteName]);

  return (
    <div
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        pointerRef.current.targetX = (e.clientX - rect.left) / Math.max(1, rect.width);
        pointerRef.current.targetY = (e.clientY - rect.top) / Math.max(1, rect.height);
        pointerRef.current.active = true;
      }}
      onPointerLeave={() => {
        pointerRef.current.targetX = 0.5;
        pointerRef.current.targetY = 0.5;
        pointerRef.current.active = false;
      }}
      className="halftone-stage relative overflow-hidden rounded-3xl border border-amber-400/25 bg-[#0c0c0f]/95 p-4 shadow-2xl shadow-black/60"
    >
      <div className="mb-2 flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.2em] text-amber-300/80">
        <span>HALFTONE PRINT // INTERACTIVE SPHERE</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
          CURSOR LIVE
        </span>
      </div>
      <canvas
        ref={canvasRef}
        className="h-[310px] w-full cursor-crosshair rounded-2xl sm:h-[360px]"
        aria-label={`${siteName} interactive halftone sphere`}
      />
    </div>
  );
}

/**
 * LED Dot Matrix Ticker strip used on the Halftone theme right under the navbar.
 */
export function HalftoneLedTicker({ siteName, bannerText }: { siteName: string; bannerText?: string }) {
  const items = [
    `${siteName.toUpperCase()} LIVE VAULT`,
    "INSTANT KEY ACTIVATION",
    "24/7 AUTOMATED DELIVERY",
    "VERIFIED DIGITAL ACCOUNTS",
    "ONE-CLICK ACCOUNT REPLACEMENT",
    bannerText ? bannerText.toUpperCase() : "REDEEM IN SECONDS",
  ];
  const segment = items.join("  ///  ");

  return (
    <div className="halftone-led-ticker border-y border-amber-400/20 bg-[#09090b]/95 py-2 overflow-hidden">
      <div className="halftone-led-track flex whitespace-nowrap font-mono text-[11px] font-bold tracking-[0.24em] text-amber-300">
        <span className="px-6">{segment}  ///  </span>
        <span className="px-6" aria-hidden="true">
          {segment}  ///  
        </span>
      </div>
    </div>
  );
}

/**
 * Prime Theme Hero Showcase: spotlights the real top best-selling product from PostgreSQL.
 */
export function PrimeBestSellerShowcase({
  product,
  siteName,
}: {
  product: {
    id: string | number;
    name: string;
    category: string | null;
    description: string | null;
    logo_url: string | null;
    purchase_url: string | null;
    in_stock: boolean;
  } | null;
  siteName: string;
}) {
  return (
    <div className="prime-showcase relative overflow-hidden rounded-3xl border border-sky-400/30 bg-gradient-to-br from-[#0b1938] via-[#071128] to-[#040a18] p-6 shadow-2xl shadow-sky-950/50">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-sky-400/20 blur-3xl"
      />
      <div className="relative z-10 flex items-center justify-between gap-2 border-b border-sky-300/15 pb-3.5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-400/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-300">
          <Award className="h-3.5 w-3.5" /> Best Seller Showcase
        </span>
        <span className="text-[11px] font-medium text-sky-200/75">{siteName} Verified</span>
      </div>

      {product ? (
        <div className="relative z-10 mt-5 space-y-5">
          <div className="flex items-center gap-4">
            {product.logo_url ? (
              <img
                src={product.logo_url}
                alt={product.name}
                className="halftone-develop-img h-16 w-16 rounded-2xl border border-sky-300/25 object-cover shadow-lg"
              />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-sky-300/30 bg-sky-400/15 text-2xl font-bold text-sky-200">
                {product.name[0]}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-sky-300">
                {product.category || "Most Popular"}
              </p>
              <h3 className="truncate text-2xl font-bold text-white">{product.name}</h3>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-slate-300">
            {product.description || "Our #1 customer choice with instant dashboard delivery and backup replacement protection."}
          </p>

          <div className="grid grid-cols-3 gap-2.5 rounded-2xl border border-sky-300/15 bg-[#050c1d]/80 p-3 text-center">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-sky-200/60">Delivery</p>
              <p className="mt-0.5 text-xs font-semibold text-white">Instant</p>
            </div>
            <div className="border-x border-sky-300/15">
              <p className="text-[10px] uppercase tracking-wider text-sky-200/60">Status</p>
              <p className="mt-0.5 text-xs font-semibold text-sky-300">
                {product.in_stock ? "In Stock" : "Restocking"}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-sky-200/60">Warranty</p>
              <p className="mt-0.5 text-xs font-semibold text-white">Protected</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/signup"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-bold text-[#041024] transition hover:bg-sky-300"
            >
              Redeem Best Seller <ArrowUpRight className="h-4 w-4" />
            </Link>
            {product.purchase_url &&
              (product.purchase_url.startsWith("/") ? (
                <Link
                  href={product.purchase_url}
                  className="inline-flex items-center justify-center rounded-xl border border-sky-300/30 bg-sky-400/10 px-4 py-2.5 text-sm font-semibold text-sky-200 transition hover:bg-sky-400/20"
                >
                  Buy Key
                </Link>
              ) : (
                <a
                  href={product.purchase_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center rounded-xl border border-sky-300/30 bg-sky-400/10 px-4 py-2.5 text-sm font-semibold text-sky-200 transition hover:bg-sky-400/20"
                >
                  Buy Key
                </a>
              ))}
          </div>
        </div>
      ) : (
        <div className="relative z-10 mt-6 space-y-4 py-4">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-400/30 bg-sky-400/15 text-sky-300">
            <Sparkles className="h-6 w-6" />
          </div>
          <h3 className="text-xl font-bold text-white">Night-Blue Instant Key Delivery</h3>
          <p className="text-sm text-slate-300">
            Redeem keys, launch verified accounts, and manage your digital products from one ultra-fast vault.
          </p>
          <Link
            href="/signup"
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-bold text-[#041024] transition hover:bg-sky-300"
          >
            Open Account Vault <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      )}
    </div>
  );
}

/**
 * Illustrated SVG artwork embedded inside the Prime theme feature cards.
 */
export function PrimeFeatureIllustration({ kind }: { kind: "deliver" | "shield" | "history" }) {
  if (kind === "deliver") {
    return (
      <svg viewBox="0 0 120 44" className="mb-3 h-10 w-28 text-sky-300" fill="none" aria-hidden="true">
        <rect x="2" y="8" width="32" height="28" rx="6" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" />
        <path d="M12 22h12m-4-4 4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M38 22h30" stroke="currentColor" strokeOpacity="0.4" strokeDasharray="3 3" strokeWidth="1.5" />
        <rect x="72" y="5" width="44" height="34" rx="7" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="94" cy="22" r="7" stroke="currentColor" strokeWidth="1.6" />
        <path d="M91 22l2 2 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === "shield") {
    return (
      <svg viewBox="0 0 120 44" className="mb-3 h-10 w-28 text-sky-300" fill="none" aria-hidden="true">
        <path
          d="M28 6l16 6v10c0 9.5-6.8 15.8-16 18-9.2-2.2-16-8.5-16-18V12l16-6z"
          fill="currentColor"
          fillOpacity="0.1"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <path d="M22 22l4 4 8-8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="58" y="11" width="54" height="22" rx="11" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.5" />
        <circle cx="71" cy="22" r="4" fill="currentColor" />
        <path d="M81 22h21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 44" className="mb-3 h-10 w-28 text-sky-300" fill="none" aria-hidden="true">
      <rect x="6" y="8" width="106" height="28" rx="7" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.5" />
      <path d="M18 17h36M18 26h24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="70" y="14" width="32" height="16" rx="8" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="86" cy="22" r="3" fill="currentColor" />
    </svg>
  );
}
