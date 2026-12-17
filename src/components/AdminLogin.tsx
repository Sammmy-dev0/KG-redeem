"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";

export default function AdminLogin({ siteName }: { siteName: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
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
      body: JSON.stringify({ email, password }),
    });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) {
      setError(d.error ?? "Sign in failed");
      return;
    }
    router.push("/admin");
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[var(--vault-bg)] via-[var(--vault-secondary)] to-[var(--vault-bg)] px-4 text-[#F5F7F5]">
      <form
        onSubmit={submit}
        className="w-full max-w-md space-y-4 rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] p-8 shadow-2xl shadow-black/50"
      >
        <div className="flex items-center gap-2.5 text-[var(--vault-accent)]">
          <ShieldCheck className="h-7 w-7" />
          <span className="text-xl font-bold">{siteName} Admin</span>
        </div>
        <h1 className="text-lg font-semibold">Administrator Sign In</h1>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Admin email"
          autoComplete="username"
          className="w-full rounded-xl border border-white/10 bg-[var(--vault-bg)] px-4 py-3 text-sm outline-none focus:border-[var(--vault-accent)]"
        />
        <input
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          autoComplete="current-password"
          className="w-full rounded-xl border border-white/10 bg-[var(--vault-bg)] px-4 py-3 text-sm outline-none focus:border-[var(--vault-accent)]"
        />
        {error && <p className="rounded-xl bg-red-500/15 px-3 py-2 text-sm text-red-300">{error}</p>}
        <button
          disabled={busy}
          className="w-full rounded-xl bg-[var(--vault-accent)] py-3 font-semibold text-[#071B10] transition hover:brightness-110 disabled:opacity-60"
        >
          {busy ? "Signing in…" : "Sign in to Admin Panel"}
        </button>
      </form>
    </main>
  );
}
