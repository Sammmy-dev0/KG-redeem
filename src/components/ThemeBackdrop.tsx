"use client";

export default function ThemeBackdrop() {
  return (
    <>
      {/* Aura soft pink glow orbs */}
      <div aria-hidden="true" className="aura-ambient-layer">
        <div className="aura-orb aura-orb-1" />
        <div className="aura-orb aura-orb-2" />
      </div>

      {/* Sellearn violet dot fibres */}
      <div aria-hidden="true" className="sellearn-fibre-layer">
        <div className="sellearn-fibre sellearn-fibre-1" />
        <div className="sellearn-fibre sellearn-fibre-2" />
        <div className="sellearn-dot-mesh" />
      </div>

      {/* Halftone living-print paper & warm amber ink wash */}
      <div aria-hidden="true" className="halftone-backdrop-layer">
        <div className="halftone-paper-grid" />
        <div className="halftone-warm-glow" />
      </div>

      {/* Prime night-blue deep radial beams */}
      <div aria-hidden="true" className="prime-backdrop-layer">
        <div className="prime-beam prime-beam-1" />
        <div className="prime-beam prime-beam-2" />
      </div>
    </>
  );
}
