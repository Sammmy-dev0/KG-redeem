"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { KeyRound, ShieldAlert, Check, Copy, User, Eye, EyeOff } from "lucide-react";

const inputWrap =
  "kg-auth-input-wrap flex h-[50px] items-center gap-2.5 rounded-[10px] border-[1.5px] border-[#ecedec] bg-white px-3 text-[#151717] transition duration-200 focus-within:border-[#2d79f3]";
const inputEl =
  "kg-auth-input h-full min-w-0 flex-1 border-none bg-transparent text-sm text-[#151717] placeholder:text-[#6b7280] outline-none";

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

export default function AuthForm({
  mode,
  siteName,
  initialError = "",
  initialVerify2fa = false,
}: {
  mode: "login" | "signup";
  siteName: string;
  logoUrl: string | null;
  initialError?: string;
  initialVerify2fa?: boolean;
}) {
  const router = useRouter();
  const [method, setMethod] = useState<"password" | "recovery">("password");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [recoveryCode, setRecoveryCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [remember, setRemember] = useState(true);
  const [showForgot, setShowForgot] = useState(false);
  const [showPw, setShowPw] = useState<Record<string, boolean>>({});
  const [step2fa, setStep2fa] = useState(initialVerify2fa && mode === "login");
  const [tfaCode, setTfaCode] = useState("");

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
    } else if (data.requires2fa) {
      setStep2fa(true);
      setTfaCode("");
    } else {
      router.push(data.mustResetPassword ? "/dashboard/settings?reset=1" : "/dashboard");
      router.refresh();
    }
  }

  async function submit2fa(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/auth/login/verify-2fa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: tfaCode }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "Invalid 6-digit code.");
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  const togglePw = (name: string) => setShowPw((s) => ({ ...s, [name]: !s[name] }));

  const field = (
    name: string,
    label: string,
    type = "text",
    auto?: string,
    placeholder?: string,
    icon: "at" | "lock" | "user" | "key" = "at"
  ) => {
    const isPassword = type === "password";
    const effectiveType = isPassword && showPw[name] ? "text" : type;

    return (
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-[#151717]">{label}</span>
        <div className={inputWrap}>
          {icon === "at" && <AtIcon />}
          {icon === "lock" && <LockIcon />}
          {icon === "user" && <User className="h-5 w-5 shrink-0 text-[#151717]" aria-hidden="true" />}
          {icon === "key" && <KeyRound className="h-5 w-5 shrink-0 text-[#151717]" aria-hidden="true" />}
          <input
            name={name}
            type={effectiveType}
            required
            autoComplete={auto}
            placeholder={placeholder}
            className={inputEl}
          />
          {isPassword && (
            <span
              role="presentation"
              onClick={(e) => {
                e.preventDefault();
                togglePw(name);
              }}
              className="cursor-pointer px-1 text-[#151717]/75 transition hover:text-[#151717]"
              title={showPw[name] ? "Hide password" : "Show password"}
            >
              {showPw[name] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </span>
          )}
        </div>
        {fieldErrors[name]?.[0] && (
          <span className="mt-1 block text-xs font-medium text-red-600">{fieldErrors[name][0]}</span>
        )}
      </label>
    );
  };

  const heroImage = mode === "signup" ? "/images/signup-hero.jpg" : "/images/login-hero.jpg";
  const heroAlt =
    mode === "signup"
      ? `${siteName} — Don't Have an Account? Register to access all our services`
      : `${siteName} — Log In to Your Account and access all your services`;

  return (
    <main className="kg-auth-shell grid min-h-screen place-items-center bg-[#000000] p-6 text-[#151717]">
      <div className="kg-auth-card grid w-full max-w-[450px] grid-cols-1 items-stretch overflow-hidden rounded-[20px] bg-white p-[30px] text-[#151717] shadow-2xl max-[520px]:p-6 lg:max-w-[1060px] lg:grid-cols-[minmax(0,1fr)_444px] lg:gap-4 lg:rounded-[32px] lg:p-5">
        <section className="hidden lg:flex lg:items-center lg:justify-start">
          <div className="w-full overflow-hidden rounded-[24px] bg-[#050505] shadow-md">
            <img src={heroImage} alt={heroAlt} className="block h-auto max-h-[720px] w-full object-contain" />
          </div>
        </section>

        <section className="flex items-center justify-center lg:justify-start lg:py-6 lg:pl-2 lg:pr-4">
          <div className="w-full max-w-[420px]">
            {recoveryCode ? (
              <div className="animate-pop mt-1 space-y-4">
            <div className="flex items-center gap-2 text-amber-600">
              <ShieldAlert className="h-5 w-5 shrink-0" />
              <h1 className="text-lg font-semibold text-[#151717]">Save your 24-character recovery code</h1>
            </div>
            <p className="text-sm text-[#6b7280]">
              Store this recovery code in a safe place. It lets you regain access if you forget your password. For your
              security, it is shown only once and cannot be viewed again.
            </p>
            <p className="select-all break-all rounded-[10px] border-[1.5px] border-[#2d79f3]/40 bg-[#f8f9fa] p-4 text-center font-mono text-base font-semibold tracking-wider text-[#151717]">
              {recoveryCode}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-[10px] border border-[#ededef] bg-white text-sm font-medium text-[#151717] transition hover:border-[#2d79f3]"
                onClick={async () => {
                  await navigator.clipboard.writeText(recoveryCode).catch(() => {});
                  setCopied(true);
                }}
              >
                {copied ? <Check className="h-4 w-4 text-[#2d79f3]" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copied" : "Copy code"}
              </button>
              <button
                type="button"
                className="h-[50px] flex-1 rounded-[10px] bg-[#151717] text-sm font-medium text-white transition hover:bg-[#252727]"
                onClick={() => {
                  router.push("/dashboard");
                  router.refresh();
                }}
              >
                I saved it
              </button>
            </div>
          </div>
        ) : step2fa ? (
          <form onSubmit={submit2fa} className="flex flex-col gap-3">
            <h1 className="text-xl font-semibold text-[#151717]">Two-Factor Verification</h1>
            <p className="text-xs leading-relaxed text-[#6b7280]">
              Enter the 6-digit code from your authenticator app to finish logging in.
            </p>
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-[#151717]">6-digit authenticator code</span>
              <div className={inputWrap}>
                <KeyRound className="h-5 w-5 shrink-0 text-[#151717]" aria-hidden="true" />
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={6}
                  autoComplete="one-time-code"
                  placeholder="123456"
                  value={tfaCode}
                  onChange={(e) => setTfaCode(e.target.value)}
                  className={`${inputEl} font-mono tracking-widest`}
                />
              </div>
            </label>
            {error && (
              <p role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {error}
              </p>
            )}
            <button
              disabled={busy}
              className="mt-2 h-[50px] w-full cursor-pointer rounded-[10px] bg-[#151717] text-[15px] font-medium text-white transition hover:bg-[#252727] active:scale-[.99] disabled:opacity-60"
            >
              {busy ? "Verifying…" : "Verify & Log in"}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep2fa(false);
                setError("");
                setTfaCode("");
              }}
              className="mt-1 text-center text-sm font-medium text-[#2d79f3] hover:underline"
            >
              &larr; Back to login
            </button>
          </form>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-3">
            <h1 className="text-xl font-semibold text-[#151717]">
              {mode === "signup" ? "Create your account" : "Welcome back"}
            </h1>

            {mode === "login" && (
              <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-[#ecedec] bg-[#f4f5f7] p-1 text-sm">
                {(["password", "recovery"] as const).map((m) => (
                  <button
                    type="button"
                    key={m}
                    onClick={() => {
                      setMethod(m);
                      setError("");
                    }}
                    className={`rounded-[8px] py-2 transition ${
                      method === m
                        ? "bg-white font-semibold text-[#151717] shadow-sm"
                        : "text-[#6b7280] hover:text-[#151717]"
                    }`}
                  >
                    {m === "password" ? "Username or email" : "Recovery code"}
                  </button>
                ))}
              </div>
            )}

            {mode === "signup" && (
              <>
                {field("username", "Username", "text", "username", "Enter your Username", "user")}
                {field("email", "Email address", "email", "email", "Enter your Email", "at")}
                {field("password", "Password", "password", "new-password", "At least 10 characters", "lock")}
                {field("confirmPassword", "Confirm password", "password", "new-password", "Repeat password", "lock")}
              </>
            )}

            {mode === "login" && method === "password" && (
              <>
                {field("identifier", "Username or email", "text", "username", "Enter your Username or Email", "at")}
                {field("password", "Password", "password", "current-password", "Enter your Password", "lock")}
              </>
            )}

            {mode === "login" && method === "recovery" && (
              <>
                {field(
                  "recoveryCode",
                  "24-character recovery code",
                  "text",
                  "off",
                  "XXXX-XXXX-XXXX-XXXX-XXXX-XXXX",
                  "key"
                )}
              </>
            )}

            {mode === "login" && (
              <div className="mt-1 flex items-center justify-between gap-2 text-sm">
                <label className="flex cursor-pointer items-center gap-2 font-normal text-[#151717]">
                  <input
                    type="checkbox"
                    name="remember"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="h-4 w-4 accent-[#2d79f3]"
                  />
                  <span>Remember me</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgot((v) => !v)}
                  className="cursor-pointer text-sm font-medium text-[#2d79f3] hover:underline"
                >
                  Forgot password?
                </button>
              </div>
            )}

            {showForgot && mode === "login" && (
              <div className="rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-700">
                Switch to the <strong>Recovery code</strong> tab above and sign in with your 24-character recovery
                code. You will be taken directly to Account Settings to set a new password.
              </div>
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
              {busy ? "Please wait…" : mode === "signup" ? "Create account" : "Log in"}
            </button>

            <div className="my-1 flex items-center gap-3 text-xs font-medium uppercase tracking-wider text-[#9ca3af]">
              <span className="h-px flex-1 bg-[#ecedec]" />
              <span>or</span>
              <span className="h-px flex-1 bg-[#ecedec]" />
            </div>

            <a
              href={`/api/auth/discord?from=${mode}&remember=${mode === "login" && !remember ? "0" : "1"}`}
              className="flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] border-[1.5px] border-[#ecedec] bg-white text-[15px] font-medium text-[#151717] transition hover:border-[#5865F2] hover:bg-[#5865F2]/[0.05] active:scale-[.99]"
            >
              <svg className="h-5 w-5 shrink-0 fill-[#5865F2]" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20.317 4.369a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.125-.094.252-.192.372-.291a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.099.246.197.373.291a.077.077 0 0 1-.006.128 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
              </svg>
              <span>Continue with Discord</span>
            </a>

            <p className="mt-1 text-center text-sm text-[#151717]">
              {mode === "signup" ? "Already have an account? " : "New here? "}
              <Link
                className="font-medium text-[#2d79f3] hover:underline"
                href={mode === "signup" ? "/login" : "/signup"}
              >
                {mode === "signup" ? "Log in" : "Create an account"}
              </Link>
            </p>
            </form>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
