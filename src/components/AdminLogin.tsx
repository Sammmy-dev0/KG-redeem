"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, Eye, EyeOff, KeyRound } from "lucide-react";

function AtIcon() {
  return (
    <svg height="20" width="20" viewBox="0 0 32 32" className="shrink-0 fill-current" aria-hidden="true">
      <path d="m30.853 13.87a15 15 0 0 0 -29.729 4.082 15.1 15.1 0 0 0 12.876 12.918 15.6 15.6 0 0 0 2.016.13 14.85 14.85 0 0 0 7.715-2.145 1 1 0 1 0 -1.031-1.711 13.007 13.007 0 1 1 5.458-6.529 2.149 2.149 0 0 1 -4.158-.759v-10.856a1 1 0 0 0 -2 0v1.726a8 8 0 1 0 .2 10.325 4.135 4.135 0 0 0 7.83.274 15.2 15.2 0 0 0 .823-7.455zm-14.853 8.13a6 6 0 1 1 6-6 6.006 6.006 0 0 1 -6 6z" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg height="20" width="20" viewBox="-64 0 512 512" className="shrink-0 fill-current" aria-hidden="true">
      <path d="m336 512h-288c-26.453125 0-48-21.523438-48-48v-224c0-26.476562 21.546875-48 48-48h288c26.453125 0 48 21.523438 48 48v224c0 26.476562-21.546875 48-48 48zm-288-288c-8.8125 0-16 7.167969-16 16v224c0 8.832031 7.1875 16 16 16h288c8.8125 0 16-7.167969 16-16v-224c0-8.832031-7.1875-16-16-16zm0 0" />
      <path d="m304 224c-8.832031 0-16-7.167969-16-16v-80c0-52.929688-43.070312-96-96-96s-96 43.070312-96 96v80c0 8.832031-7.167969 16-16 16s-16-7.167969-16-16v-80c0-70.59375 57.40625-128 128-128s128 57.40625 128 128v80c0 8.832031-7.167969 16-16 16zm0 0" />
    </svg>
  );
}

export default function AdminLogin({ siteName }: { siteName: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [step, setStep] = useState<"credentials" | "2fa">("credentials");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submitCredentials(e: React.FormEvent) {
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
      setError(d.error ?? "Invalid email or password");
      return;
    }
    if (d.requires2fa) {
      setStep("2fa");
      setCode("");
      return;
    }
    router.push("/admin");
    router.refresh();
  }

  async function submit2fa(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await fetch("/api/admin/login/verify-2fa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) {
      setError(d.error ?? "Invalid verification code");
      return;
    }
    router.push("/admin");
    router.refresh();
  }

  return (
    <main className="kg-auth-shell grid min-h-screen place-items-center bg-[#202020] p-6 text-[#151717]">
      <form
        onSubmit={step === "credentials" ? submitCredentials : submit2fa}
        className="kg-auth-card flex w-full max-w-[450px] flex-col gap-3 rounded-[20px] bg-white p-[30px] shadow-2xl shadow-black/50 max-[520px]:p-6"
      >
        <div className="flex items-center gap-2.5 text-[#151717]">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#151717] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <span className="text-xl font-bold tracking-tight">{siteName} Admin Panel</span>
        </div>

        {step === "credentials" ? (
          <>
            <div className="mt-1">
              <h1 className="text-lg font-semibold text-[#151717]">Administrator Sign In</h1>
              <p className="mt-0.5 text-xs text-[#6b7280]">
                Restricted area. Enter your authorized admin email and password.
              </p>
            </div>

            <label className="mt-1 block">
              <span className="mb-1.5 block text-sm font-semibold text-[#151717]">Admin Email</span>
              <div className="flex h-[50px] items-center gap-2.5 rounded-[10px] border-[1.5px] border-[#ecedec] bg-white px-3 transition duration-200 focus-within:border-[#2d79f3]">
                <AtIcon />
                <input
                  type="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter Admin Email"
                  autoComplete="email"
                  className="h-full min-w-0 flex-1 border-none bg-transparent text-sm text-[#151717] placeholder:text-[#6b7280] outline-none"
                />
              </div>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-[#151717]">Password</span>
              <div className="flex h-[50px] items-center gap-2.5 rounded-[10px] border-[1.5px] border-[#ecedec] bg-white px-3 transition duration-200 focus-within:border-[#2d79f3]">
                <LockIcon />
                <input
                  type={showPw ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter Admin Password"
                  autoComplete="current-password"
                  className="h-full min-w-0 flex-1 border-none bg-transparent text-sm text-[#151717] placeholder:text-[#6b7280] outline-none"
                />
                <span
                  role="presentation"
                  onClick={() => setShowPw((v) => !v)}
                  className="cursor-pointer px-1 text-[#151717]/75 transition hover:text-[#151717]"
                  title={showPw ? "Hide password" : "Show password"}
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </span>
              </div>
            </label>
          </>
        ) : (
          <>
            <div className="mt-1">
              <h1 className="text-lg font-semibold text-[#151717]">Two-Factor Verification</h1>
              <p className="mt-0.5 text-xs text-[#6b7280]">
                Enter the 6-digit code from your authenticator app or an 8-character backup code.
              </p>
            </div>

            <label className="mt-1 block">
              <span className="mb-1.5 block text-sm font-semibold text-[#151717]">Verification Code</span>
              <div className="flex h-[50px] items-center gap-2.5 rounded-[10px] border-[1.5px] border-[#ecedec] bg-white px-3 transition duration-200 focus-within:border-[#2d79f3]">
                <KeyRound className="h-5 w-5 shrink-0 text-[#151717]" />
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={12}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123456 or XXXX-XXXX"
                  autoComplete="one-time-code"
                  className="h-full min-w-0 flex-1 border-none bg-transparent font-mono text-sm tracking-widest text-[#151717] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#6b7280] outline-none"
                />
              </div>
            </label>

            <button
              type="button"
              onClick={() => {
                setStep("credentials");
                setError("");
                setCode("");
              }}
              className="self-start text-xs font-medium text-[#2d79f3] hover:underline"
            >
              &larr; Back to password
            </button>
          </>
        )}

        {error && (
          <p role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </p>
        )}

        <button
          disabled={busy}
          className="mt-2 h-[50px] w-full cursor-pointer rounded-[10px] bg-[#151717] text-[15px] font-medium text-white transition hover:bg-[#252727] active:scale-[.99] disabled:opacity-60"
        >
          {busy ? "Verifying…" : step === "credentials" ? "Unlock Admin Panel" : "Verify & Unlock"}
        </button>

        <p className="mt-1 text-center text-sm text-[#6b7280]">
          <Link href="/" className="font-medium text-[#2d79f3] hover:underline">
            &larr; Back to {siteName}
          </Link>
        </p>
      </form>
    </main>
  );
}
