"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { KeyRound, ShieldAlert, Check, Copy, User, Eye, EyeOff } from "lucide-react";

const inputWrap =
  "flex h-[50px] items-center gap-2.5 rounded-[10px] border-[1.5px] border-[#ecedec] bg-white px-3 transition duration-200 focus-within:border-[#2d79f3]";
const inputEl =
  "h-full min-w-0 flex-1 border-none bg-transparent text-sm text-[#151717] placeholder:text-[#6b7280] outline-none";

function AtIcon() {
  return (
    <svg height="20" width="20" viewBox="0 0 32 32" className="shrink-0 fill-[#151717]" aria-hidden="true">
      <path d="m30.853 13.87a15 15 0 0 0 -29.729 4.082 15.1 15.1 0 0 0 12.876 12.918 15.6 15.6 0 0 0 2.016.13 14.85 14.85 0 0 0 7.715-2.145 1 1 0 1 0 -1.031-1.711 13.007 13.007 0 1 1 5.458-6.529 2.149 2.149 0 0 1 -4.158-.759v-10.856a1 1 0 0 0 -2 0v1.726a8 8 0 1 0 .2 10.325 4.135 4.135 0 0 0 7.83.274 15.2 15.2 0 0 0 .823-7.455zm-14.853 8.13a6 6 0 1 1 6-6 6.006 6.006 0 0 1 -6 6z" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg height="20" width="20" viewBox="-64 0 512 512" className="shrink-0 fill-[#151717]" aria-hidden="true">
      <path d="m336 512h-288c-26.453125 0-48-21.523438-48-48v-224c0-26.476562 21.546875-48 48-48h288c26.453125 0 48 21.523438 48 48v224c0 26.476562-21.546875 48-48 48zm-288-288c-8.8125 0-16 7.167969-16 16v224c0 8.832031 7.1875 16 16 16h288c8.8125 0 16-7.167969 16-16v-224c0-8.832031-7.1875-16-16-16zm0 0" />
      <path d="m304 224c-8.832031 0-16-7.167969-16-16v-80c0-52.929688-43.070312-96-96-96s-96 43.070312-96 96v80c0 8.832031-7.167969 16-16 16s-16-7.167969-16-16v-80c0-70.59375 57.40625-128 128-128s128 57.40625 128 128v80c0 8.832031-7.167969 16-16 16zm0 0" />
    </svg>
  );
}

export default function AuthForm({
  mode,
  siteName,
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
  const [showPw, setShowPw] = useState<Record<string, boolean>>({});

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
    <main className="grid min-h-screen place-items-center bg-[#000000] p-6 text-[#151717]">
      <div className="grid w-full max-w-[450px] grid-cols-1 items-stretch overflow-hidden rounded-[20px] bg-white p-[30px] text-[#151717] shadow-2xl max-[520px]:p-6 lg:max-w-[1060px] lg:grid-cols-[minmax(0,1fr)_444px] lg:gap-4 lg:rounded-[32px] lg:p-5">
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
                  <input type="checkbox" name="remember" className="h-4 w-4 accent-[#2d79f3]" />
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
