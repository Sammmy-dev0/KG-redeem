"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, Lock } from "lucide-react";

export default function AdminLogin({ siteName }: { siteName: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) {
      setError(d.error ?? "Invalid password");
      return;
    }
    router.push("/admin");
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[var(--vault-bg)] via-[var(--vault-secondary)] to-[var(--vault-bg)] px-4 text-[#F5F7F5]">
      <form
        onSubmit={submit}
        className="w-full max-w-md space-y-5 rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] p-8 shadow-2xl shadow-black/50"
      >
        <div className="flex items-center gap-2.5 text-[var(--vault-accent)]">
          <ShieldCheck className="h-7 w-7" />
          <span className="text-xl font-bold">{siteName} Admin Panel</span>
        </div>
        <div>
          <h1 className="text-lg font-semibold">Enter Admin Password</h1>
          <p className="mt-1 text-xs text-[#A5B5A9]">Protected area. Enter your administrator password to continue.</p>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[var(--vault-bg)] px-4 py-3 focus-within:border-[var(--vault-accent)] focus-within:ring-2 focus-within:ring-[var(--vault-accent)]/30">
          <Lock className="h-4 w-4 shrink-0 text-[var(--vault-accent)]" />
          <input
            type="password"
            required
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Admin password"
            autoComplete="current-password"
            className="min-w-0 flex-1 bg-transparent text-sm text-[#F5F7F5] outline-none placeholder:text-[#A5B5A9]/60"
          />
        </div>
        {error && <p className="rounded-xl bg-red-500/15 px-3 py-2 text-sm text-red-300">{error}</p>}
        <button
          disabled={busy}
          className="w-full rounded-xl bg-[var(--vault-accent)] py-3 font-semibold text-[#071B10] transition hover:brightness-110 disabled:opacity-60"
        >
          {busy ? "Verifying…" : "Unlock Admin Panel"}
        </button>
        <p className="text-center text-xs text-[#A5B5A9]">
          <Link href="/" className="hover:text-white">
            &larr; Back to {siteName}
          </Link>
        </p>
      </form>
    </main>
  );
}
