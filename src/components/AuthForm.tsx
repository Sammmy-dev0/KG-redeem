"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { KeyRound, ShieldAlert, Check, Copy } from "lucide-react";

const inputCls =
  "w-full rounded-xl border border-white/10 bg-[var(--vault-bg)] px-4 py-3 text-[#F5F7F5] placeholder:text-[#A5B5A9]/60 outline-none transition focus:border-[var(--vault-accent)] focus:ring-2 focus:ring-[var(--vault-accent)]/30";

export default function AuthForm({
  mode,
  siteName,
  logoUrl,
}: {
  mode: "login" | "signup";
  siteName: string;
  logoUrl: string | null;
}) {
  const router = useRouter();
  const [method, setMethod] = useState<"password" | "recovery">("password");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [recoveryCode, setRecoveryCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [showForgot, setShowForgot] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setFieldErrors({});

    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const url = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
    const body =
      mode === "signup"
        ? f
        : method === "password"
        ? { method, identifier: f.identifier, password: f.password, remember: Boolean(f.remember) }
        : { method, recoveryCode: f.recoveryCode, remember: Boolean(f.remember) };

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);

    if (!res.ok) {
      setFieldErrors(data.errors ?? {});
      setError(data.error ?? "Authentication failed.");
      return;
    }

    if (mode === "signup") {
      setRecoveryCode(data.recoveryCode);
    } else {
      router.push(data.mustResetPassword ? "/dashboard/settings?reset=1" : "/dashboard");
      router.refresh();
    }
  }

  const field = (name: string, label: string, type = "text", auto?: string, placeholder?: string) => (
    <label className="block">
      <span className="mb-1.5 block text-sm text-[#A5B5A9]">{label}</span>
      <input name={name} type={type} required autoComplete={auto} placeholder={placeholder} className={inputCls} />
      {fieldErrors[name]?.[0] && <span className="mt-1 block text-sm text-red-300">{fieldErrors[name][0]}</span>}
    </label>
  );

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[var(--vault-bg)] via-[var(--vault-secondary)] to-[var(--vault-bg)] px-4 py-10 text-[#F5F7F5]">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] p-7 shadow-2xl shadow-black/50 sm:p-8">
        <Link href="/" className="inline-flex items-center gap-2.5">
          {logoUrl ? (
            <img src={logoUrl} alt={siteName} className="h-9 w-9 rounded-xl object-cover" />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]">
              <KeyRound className="h-5 w-5" />
            </div>
          )}
          <span className="text-2xl font-bold tracking-tight text-[var(--vault-accent)]">{siteName}</span>
        </Link>

        {recoveryCode ? (
          <div className="animate-pop mt-6 space-y-4">
            <div className="flex items-center gap-2 text-amber-300">
              <ShieldAlert className="h-5 w-5 shrink-0" />
              <h1 className="text-xl font-semibold text-[#F5F7F5]">Save your 24-character recovery code</h1>
            </div>
            <p className="text-sm text-[#A5B5A9]">
              Store this recovery code in a safe place. It lets you regain access if you forget your password. For your
              security, it is shown only once and cannot be viewed again.
            </p>
            <p className="select-all break-all rounded-2xl border border-[var(--vault-accent)]/40 bg-[var(--vault-bg)] p-4 text-center font-mono text-base tracking-wider text-[var(--vault-accent)]">
              {recoveryCode}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 py-3 text-sm transition hover:bg-white/5"
                onClick={async () => {
                  await navigator.clipboard.writeText(recoveryCode).catch(() => {});
                  setCopied(true);
                }}
              >
                {copied ? <Check className="h-4 w-4 text-[var(--vault-accent)]" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copied" : "Copy code"}
              </button>
              <button
                type="button"
                className="flex-1 rounded-xl bg-[var(--vault-accent)] py-3 text-sm font-semibold text-[#071B10] transition hover:brightness-110"
                onClick={() => {
                  router.push("/dashboard");
                  router.refresh();
                }}
              >
                I saved it
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <h1 className="text-xl font-semibold">{mode === "signup" ? "Create your account" : "Welcome back"}</h1>

            {mode === "login" && (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--vault-bg)] p-1 text-sm">
                {(["password", "recovery"] as const).map((m) => (
                  <button
                    type="button"
                    key={m}
                    onClick={() => {
                      setMethod(m);
                      setError("");
                    }}
                    className={`rounded-lg py-2 transition ${
                      method === m ? "bg-[var(--vault-card)] font-medium text-[var(--vault-accent)]" : "text-[#A5B5A9]"
                    }`}
                  >
                    {m === "password" ? "Username or email" : "Recovery code"}
                  </button>
                ))}
              </div>
            )}

            {mode === "signup" && (
              <>
                {field("username", "Username", "text", "username", "3-24 characters")}
                {field("email", "Email address", "email", "email", "you@example.com")}
                {field("password", "Password", "password", "new-password", "At least 10 characters")}
                {field("confirmPassword", "Confirm password", "password", "new-password", "Repeat password")}
              </>
            )}

            {mode === "login" && method === "password" && (
              <>
                {field("identifier", "Username or email", "text", "username", "Enter username or email")}
                {field("password", "Password", "password", "current-password", "Enter your password")}
              </>
            )}

            {mode === "login" && method === "recovery" && (
              <>
                {field(
                  "recoveryCode",
                  "24-character recovery code",
                  "text",
                  "off",
                  "XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                )}
              </>
            )}

            {mode === "login" && (
              <div className="flex items-center justify-between text-sm">
                <label className="flex items-center gap-2 text-[#A5B5A9]">
                  <input type="checkbox" name="remember" className="accent-[var(--vault-accent)]" /> Remember me (30d)
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgot((v) => !v)}
                  className="text-xs text-[var(--vault-accent)] hover:underline"
                >
                  Forgot password?
                </button>
              </div>
            )}

            {showForgot && mode === "login" && (
              <div className="rounded-xl border border-[var(--vault-accent)]/25 bg-[var(--vault-bg)] p-3 text-xs text-[#A5B5A9]">
                Switch to the <strong className="text-white">Recovery code</strong> tab above and sign in with your
                24-character recovery code. You will be taken directly to Account Settings to set a new password.
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-xl bg-red-500/15 px-3 py-2 text-sm text-red-300">
                {error}
              </p>
            )}

            <button
              disabled={busy}
              className="w-full rounded-xl bg-[var(--vault-accent)] py-3 font-semibold text-[#071B10] transition hover:brightness-110 active:scale-[.98] disabled:opacity-60"
            >
              {busy ? "Please wait…" : mode === "signup" ? "Create account" : "Log in"}
            </button>

            <p className="text-center text-sm text-[#A5B5A9]">
              {mode === "signup" ? "Already have an account? " : "New here? "}
              <Link className="text-[var(--vault-accent)] hover:underline" href={mode === "signup" ? "/login" : "/signup"}>
                {mode === "signup" ? "Log in" : "Create an account"}
              </Link>
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
