"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Gift, Sparkles, Trophy, Users, X } from "lucide-react";

type PublicGiveaway = {
  id: string;
  title: string;
  description: string;
  prize_type: "product" | "custom";
  product_name: string | null;
  custom_prize: string | null;
  winner_count: number;
  target_mode: "both" | "discord" | "website";
  banner_url: string | null;
  require_discord_member: boolean;
  required_role_id: string | null;
  bonus_role_id: string | null;
  bonus_multiplier: number;
  min_redeems: number;
  status: "active" | "ended";
  ends_at: string;
  ended_at: string | null;
  entry_count: number;
  total_weight: number;
  my_weight: number | null;
  my_contact_telegram: string | null;
  my_contact_discord: string | null;
  winners: Array<{ display_name: string }>;
};

type MyWin = {
  id: string;
  giveaway_id: string;
  won_key_code: string | null;
  created_at: string;
  title: string;
  prize_type: "product" | "custom";
  custom_prize: string | null;
  product_name: string | null;
  already_redeemed: boolean;
};

const card =
  "rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] shadow-xl shadow-black/30";
const inp =
  "w-full rounded-xl border border-white/15 bg-[var(--vault-bg)] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[var(--vault-accent)]";

function formatRemaining(endsAt: string, nowMs: number) {
  const diff = Math.max(0, new Date(endsAt).getTime() - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return { d, h, m, s, ended: diff <= 0 };
}

export default function GiveawaysCustomer() {
  const router = useRouter();
  const [giveaways, setGiveaways] = useState<PublicGiveaway[] | null>(null);
  const [myWins, setMyWins] = useState<MyWin[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState("");
  const [flash, setFlash] = useState<{ msg: string; err?: boolean } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Contact modal state when clicking Enter Giveaway
  const [modalGw, setModalGw] = useState<PublicGiveaway | null>(null);
  const [contactTelegram, setContactTelegram] = useState("");
  const [contactDiscord, setContactDiscord] = useState("");
  const [modalErr, setModalErr] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/giveaways", { cache: "no-store" });
    if (r.status === 401) {
      router.push("/login");
      return;
    }
    const d = await r.json().catch(() => ({}));
    setGiveaways(d.giveaways ?? []);
    setMyWins(d.myWins ?? []);
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  function openEnterModal(gw: PublicGiveaway) {
    if (gw.my_weight) {
      leaveGiveaway(gw);
      return;
    }
    setModalErr("");
    setModalGw(gw);
  }

  async function submitEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!modalGw) return;
    if (!contactTelegram.trim() && !contactDiscord.trim()) {
      setModalErr("Please enter your Telegram or Discord username so we can contact you if you win.");
      return;
    }
    setBusyId(modalGw.id);
    setModalErr("");
    setFlash(null);

    const r = await fetch("/api/giveaways", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "enter",
        giveawayId: modalGw.id,
        contactTelegram: contactTelegram.trim() || undefined,
        contactDiscord: contactDiscord.trim() || undefined,
      }),
    });
    const d = await r.json().catch(() => ({}));
    setBusyId(null);
    if (!r.ok) {
      setModalErr(d.error || "Could not enter giveaway.");
      return;
    }
    const title = modalGw.title;
    setModalGw(null);
    setFlash({ msg: `Entered "${title}" (${d.weight ?? 1}× entry)! Good luck!` });
    await load();
  }

  async function leaveGiveaway(gw: PublicGiveaway) {
    setBusyId(gw.id);
    setFlash(null);
    const r = await fetch("/api/giveaways", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "leave", giveawayId: gw.id }),
    });
    const d = await r.json().catch(() => ({}));
    setBusyId(null);
    if (!r.ok) {
      setFlash({ msg: d.error || "Could not update entry.", err: true });
      return;
    }
    setFlash({ msg: `Left "${gw.title}".` });
    await load();
  }

  async function claimWonKey(win: MyWin) {
    if (!win.won_key_code) return;
    setRedeemingId(win.id);
    setFlash(null);
    const r = await fetch("/api/redeem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: win.won_key_code }),
    });
    const d = await r.json().catch(() => ({}));
    setRedeemingId(null);
    if (!r.ok) {
      setFlash({ msg: d.error || "Could not redeem prize key.", err: true });
      return;
    }
    router.push("/dashboard/inventory");
  }

  const active = (giveaways ?? []).filter((g) => g.status === "active");
  const ended = (giveaways ?? []).filter((g) => g.status === "ended");

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 pb-20 sm:px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--vault-accent)]">
          Community Drops
        </p>
        <h1 className="mt-1 flex items-center gap-2.5 text-3xl font-semibold text-white">
          <Gift className="h-7 w-7 text-[var(--vault-accent)]" />
          Giveaways
        </h1>
        <p className="mt-1 text-sm text-[#A5B5A9]">
          Enter live KG Keys giveaways using your Telegram or Discord username so we can contact you if you win.
        </p>
      </div>

      {flash && (
        <p
          className={`rounded-2xl border px-4 py-3 text-sm ${
            flash.err
              ? "border-red-400/30 bg-red-500/15 text-red-300"
              : "border-[var(--vault-accent)]/35 bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]"
          }`}
        >
          {flash.msg}
        </p>
      )}

      {/* WON PRIZES */}
      {myWins.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-amber-300">
            <Trophy className="h-5 w-5" /> Your Won Giveaway Prizes
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {myWins.map((w) => (
              <div
                key={w.id}
                className="rounded-3xl border border-amber-400/35 bg-gradient-to-br from-amber-500/10 to-[var(--vault-card)] p-5 shadow-xl"
              >
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">Winner Reward</p>
                <h3 className="mt-1 text-lg font-bold text-white">{w.title}</h3>
                <p className="text-sm text-[#A5B5A9]">
                  Prize: <strong className="text-white">{w.product_name || w.custom_prize || "Prize"}</strong>
                </p>

                {w.won_key_code && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-[var(--vault-accent)]/45 bg-[var(--vault-bg)] px-3.5 py-2.5">
                    <span className="font-mono text-sm font-semibold text-white">{w.won_key_code}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard?.writeText(w.won_key_code!).catch(() => {});
                          setCopiedId(w.id);
                          setTimeout(() => setCopiedId(""), 1500);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
                      >
                        {copiedId === w.id ? <Check className="h-3.5 w-3.5 text-[var(--vault-accent)]" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedId === w.id ? "Copied" : "Copy"}
                      </button>
                      {!w.already_redeemed ? (
                        <button
                          type="button"
                          disabled={redeemingId === w.id}
                          onClick={() => claimWonKey(w)}
                          className="rounded-xl bg-[var(--vault-accent)] px-3.5 py-1.5 text-xs font-semibold text-[#071B10] hover:brightness-110 disabled:opacity-50"
                        >
                          {redeemingId === w.id ? "Redeeming…" : "Redeem Now →"}
                        </button>
                      ) : (
                        <span className="rounded-xl bg-white/10 px-3 py-1.5 text-xs text-[#A5B5A9]">Redeemed ✓</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* LIVE GIVEAWAYS */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
          <Sparkles className="h-5 w-5 text-[var(--vault-accent)]" /> Active Giveaways ({active.length})
        </h2>

        {giveaways === null ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[0, 1].map((i) => (
              <div key={i} className="h-60 animate-pulse rounded-3xl bg-[var(--vault-card)]/60" />
            ))}
          </div>
        ) : active.length === 0 ? (
          <div className={`${card} p-8 text-center text-sm text-[#A5B5A9]`}>
            No active giveaways right now — check back soon!
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {active.map((gw) => {
              const rem = formatRemaining(gw.ends_at, nowMs);
              const entered = Boolean(gw.my_weight);
              const prizeName =
                gw.prize_type === "product" ? gw.product_name || "KG Product Key" : gw.custom_prize || "Prize";
              const odds =
                gw.total_weight > 0 && entered
                  ? Math.min(100, Math.round(((gw.my_weight! * gw.winner_count) / gw.total_weight) * 1000) / 10)
                  : gw.entry_count > 0
                    ? Math.min(100, Math.round((gw.winner_count / (gw.entry_count + 1)) * 1000) / 10)
                    : 100;

              const contactSummary = [
                gw.my_contact_telegram ? `Telegram ${gw.my_contact_telegram}` : null,
                gw.my_contact_discord ? `Discord ${gw.my_contact_discord}` : null,
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <article key={gw.id} className={`${card} flex flex-col justify-between overflow-hidden p-6`}>
                  <div>
                    {gw.banner_url && (
                      <img
                        src={gw.banner_url}
                        alt=""
                        className="mb-4 max-h-40 w-full rounded-2xl border border-white/10 object-cover"
                      />
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full border border-[var(--vault-accent)]/35 bg-[var(--vault-accent)]/15 px-3 py-1 text-xs font-semibold text-[var(--vault-accent)]">
                        🎁 {gw.winner_count}× {prizeName}
                      </span>
                      <span className="flex items-center gap-1 text-xs text-[#A5B5A9]">
                        <Users className="h-3.5 w-3.5" /> {gw.entry_count} Entered · ~{odds}% odds
                      </span>
                    </div>

                    <h3 className="mt-3 text-xl font-bold text-white">{gw.title}</h3>
                    {gw.description && <p className="mt-1 text-sm text-[#A5B5A9]">{gw.description}</p>}

                    {/* Countdown */}
                    <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                      {[
                        { label: "Days", val: rem.d },
                        { label: "Hours", val: rem.h },
                        { label: "Mins", val: rem.m },
                        { label: "Secs", val: rem.s },
                      ].map((box) => (
                        <div
                          key={box.label}
                          className="rounded-2xl border border-white/10 bg-[var(--vault-bg)] py-2"
                        >
                          <p className="font-mono text-lg font-bold text-[var(--vault-accent)]">
                            {String(box.val).padStart(2, "0")}
                          </p>
                          <p className="text-[10px] uppercase text-[#A5B5A9]">{box.label}</p>
                        </div>
                      ))}
                    </div>

                    {/* Requirements */}
                    <div className="mt-4 flex flex-wrap gap-1.5 text-[11px]">
                      {gw.require_discord_member && (
                        <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-white">
                          ✓ Discord Server Member
                        </span>
                      )}
                      {gw.min_redeems > 0 && (
                        <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-white">
                          🔑 {gw.min_redeems}+ Redeemed Keys
                        </span>
                      )}
                      {gw.bonus_role_id && gw.bonus_multiplier > 1 && (
                        <span className="rounded-full border border-[var(--vault-accent)]/30 bg-[var(--vault-accent)]/10 px-2.5 py-1 text-[var(--vault-accent)]">
                          ⚡ Bonus Role: {gw.bonus_multiplier}× entries
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 border-t border-white/10 pt-4">
                    {gw.target_mode === "discord" ? (
                      <span className="inline-block text-xs text-[#A5B5A9]">
                        💬 Discord-only giveaway — click <strong>Enter Giveaway</strong> inside our Discord channel.
                      </span>
                    ) : (
                      <div className="space-y-2">
                        <button
                          type="button"
                          disabled={busyId === gw.id || rem.ended}
                          onClick={() => openEnterModal(gw)}
                          className={`w-full rounded-xl py-3 text-sm font-semibold transition disabled:opacity-50 ${
                            entered
                              ? "border border-[var(--vault-accent)]/40 bg-[var(--vault-accent)]/15 text-[var(--vault-accent)] hover:bg-white/5"
                              : "bg-[var(--vault-accent)] text-[#071B10] hover:brightness-110"
                          }`}
                        >
                          {busyId === gw.id
                            ? "Updating…"
                            : entered
                              ? `✓ Entered (${gw.my_weight}×) — Click to Leave`
                              : "🎉 Enter Giveaway Now"}
                        </button>
                        {entered && contactSummary && (
                          <p className="text-center text-xs text-[#A5B5A9]">
                            Contact on win: <strong className="text-white">{contactSummary}</strong>
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* PAST WINNERS */}
      {ended.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-white">Recent Winners</h2>
          <div className={`${card} divide-y divide-white/10 overflow-hidden`}>
            {ended.map((gw) => (
              <div key={gw.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <div>
                  <p className="font-semibold text-white">{gw.title}</p>
                  <p className="text-xs text-[#A5B5A9]">
                    Prize: {gw.prize_type === "product" ? gw.product_name || "Product Key" : gw.custom_prize} ·{" "}
                    {gw.entry_count} entries
                  </p>
                </div>
                <div className="text-right text-xs">
                  <p className="font-semibold text-[var(--vault-accent)]">
                    🏆{" "}
                    {gw.winners.length > 0
                      ? gw.winners.map((w) => w.display_name).join(", ")
                      : "No entrants"}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* CONTACT INFO MODAL ("How can we contact you?") */}
      {modalGw && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className={`${card} w-full max-w-md p-6`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--vault-accent)]">
                  Enter Giveaway
                </p>
                <h3 className="mt-0.5 text-xl font-bold text-white">How can we contact you?</h3>
                <p className="mt-1 text-xs text-[#A5B5A9]">
                  Enter your Telegram or Discord username so we can contact you if you win{" "}
                  <strong className="text-white">{modalGw.title}</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalGw(null)}
                className="rounded-lg p-1.5 text-[#A5B5A9] hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={submitEntry} className="mt-5 space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#A5B5A9]">
                  Telegram Username (for Telegram members)
                </span>
                <input
                  value={contactTelegram}
                  onChange={(e) => setContactTelegram(e.target.value)}
                  placeholder="@your_telegram"
                  className={inp}
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#A5B5A9]">
                  Discord Username (for Discord members)
                </span>
                <input
                  value={contactDiscord}
                  onChange={(e) => setContactDiscord(e.target.value)}
                  placeholder="your_discord"
                  className={inp}
                />
              </label>

              <p className="text-[11px] text-[#A5B5A9]">
                Provide at least one contact method (Telegram, Discord, or both).
              </p>

              {modalErr && (
                <p className="rounded-xl border border-red-400/30 bg-red-500/15 px-3 py-2 text-xs text-red-300">
                  {modalErr}
                </p>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setModalGw(null)}
                  className="flex-1 rounded-xl border border-white/15 py-2.5 text-sm font-medium text-white hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === modalGw.id}
                  className="flex-1 rounded-xl bg-[var(--vault-accent)] py-2.5 text-sm font-semibold text-[#071B10] hover:brightness-110 disabled:opacity-50"
                >
                  {busyId === modalGw.id ? "Entering…" : "Confirm Entry"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
