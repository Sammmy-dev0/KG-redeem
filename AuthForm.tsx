"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { BRAND } from "@/lib/brand";

const inputCls = "w-full rounded-xl border border-white/10 bg-[#071B10] px-4 py-3 text-[#F5F7F5] placeholder:text-[#A5B5A9]/60 outline-none transition focus:border-[#65D99A] focus:ring-2 focus:ring-[#65D99A]/30";

export default function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [method, setMethod] = useState<"password" | "recovery">("password");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [recoveryCode, setRecoveryCode] = useState("");
  const [copied, setCopied] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(""); setFieldErrors({});
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const url = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
    const body = mode === "signup" ? f
      : method === "password" ? { method, identifier: f.identifier, password: f.password, remember: !!f.remember }
      : { method, recoveryCode: f.recoveryCode, remember: !!f.remember };
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setFieldErrors(data.errors ?? {}); setError(data.error ?? ""); return; }
    if (mode === "signup") setRecoveryCode(data.recoveryCode); else router.push("/dashboard");
  }

  const field = (name: string, label: string, type = "text", auto?: string) => (
    <label className="block">
      <span className="mb-1.5 block text-sm text-[#A5B5A9]">{label}</span>
      <input name={name} type={type} required autoComplete={auto} className={inputCls} />
      {fieldErrors[name]?.[0] && <span className="mt-1 block text-sm text-red-300">{fieldErrors[name][0]}</span>}
    </label>
  );

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#071B10] px-4 py-10 text-[#F5F7F5]">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-gradient-to-br from-[#153522] to-[#102719] p-8 shadow-2xl shadow-black/40">
        <p className="text-3xl font-semibold tracking-tight text-[#65D99A]">{BRAND}</p>

        {recoveryCode ? (
          <div className="mt-6 space-y-4">
            <h1 className="text-xl font-semibold">Save your recovery code</h1>
            <p className="text-sm text-[#A5B5A9]">This code can log you in if you forget your password. It is shown only once and we cannot show it again.</p>
            <p className="select-all break-all rounded-xl border border-[#65D99A]/40 bg-[#071B10] p-4 text-center font-mono text-lg tracking-wider">{recoveryCode}</p>
            <div className="flex gap-3">
              <button className="flex-1 rounded-xl border border-white/15 py-3 transition hover:bg-white/5"
                onClick={async () => { await navigator.clipboard.writeText(recoveryCode).catch(() => {}); setCopied(true); }}>
                {copied ? "Copied" : "Copy code"}
              </button>
              <button className="flex-1 rounded-xl bg-[#65D99A] py-3 font-medium text-[#071B10] transition hover:brightness-110"
                onClick={() => router.push("/dashboard")}>I saved it</button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <h1 className="text-xl font-semibold">{mode === "signup" ? "Create your account" : "Log in"}</h1>

            {mode === "login" && (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#071B10] p-1 text-sm">
                {(["password", "recovery"] as const).map(m => (
                  <button type="button" key={m} onClick={() => setMethod(m)}
                    className={`rounded-lg py-2 transition ${method === m ? "bg-[#153522] text-[#65D99A]" : "text-[#A5B5A9]"}`}>
                    {m === "password" ? "Username or email" : "Recovery code"}
                  </button>
                ))}
              </div>
            )}

            {mode === "signup" && <>{field("username", "Username", "text", "username")}{field("email", "Email address", "email", "email")}
              {field("password", "Password", "password", "new-password")}{field("confirmPassword", "Confirm password", "password", "new-password")}</>}
            {mode === "login" && method === "password" && <>{field("identifier", "Username or email", "text", "username")}{field("password", "Password", "password", "current-password")}</>}
            {mode === "login" && method === "recovery" && field("recoveryCode", "24-character recovery code")}

            {mode === "login" && (
              <label className="flex items-center gap-2 text-sm text-[#A5B5A9]">
                <input type="checkbox" name="remember" className="accent-[#65D99A]" /> Remember me for 30 days
              </label>
            )}
            {error && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}
            <button disabled={busy} className="w-full rounded-xl bg-[#65D99A] py-3 font-medium text-[#071B10] transition hover:brightness-110 active:scale-[.98] disabled:opacity-60">
              {busy ? "Please wait…" : mode === "signup" ? "Create account" : "Log in"}
            </button>
            {mode === "login" && <p className="text-center text-xs text-[#A5B5A9]">Forgot your password? Log in with your recovery code.</p>}
            <p className="text-center text-sm text-[#A5B5A9]">
              {mode === "signup" ? "Already have an account? " : "New here? "}
              <Link className="text-[#65D99A] hover:underline" href={mode === "signup" ? "/login" : "/signup"}>{mode === "signup" ? "Log in" : "Create an account"}</Link>
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
