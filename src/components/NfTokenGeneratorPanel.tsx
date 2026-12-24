"use client";

import { useEffect, useState } from "react";
import { Check, ClipboardPaste, Copy, ExternalLink, KeyRound, PackagePlus, Sparkles, Trash2, Upload } from "lucide-react";

type AdminApiFn = (path: string, body?: unknown) => Promise<any>;

type GeneratedItem = {
  id: string;
  token: string;
  loginUrl: string;
  expiresUnix: number | null;
  expiresIso: string | null;
  detectedKeys: string[];
  rawCookie: string;
  createdAt: string;
};

function formatRemaining(expiresIso: string | null): string {
  if (!expiresIso) return "Unknown expiry";
  const diffMs = new Date(expiresIso).getTime() - Date.now();
  if (diffMs <= 0) return "Expired";
  const mins = Math.floor(diffMs / 60_000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `Expires in ${days}d ${hours % 24}h`;
  if (hours > 0) return `Expires in ${hours}h ${mins % 60}m`;
  return `Expires in ${mins}m`;
}

export default function NfTokenGeneratorPanel({
  api,
  inp,
  card,
  btn,
  ghost,
}: {
  api: AdminApiFn;
  inp: string;
  card: string;
  btn: string;
  ghost: string;
}) {
  const [cookieText, setCookieText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<GeneratedItem | null>(null);
  const [history, setHistory] = useState<GeneratedItem[]>([]);
  const [copiedKey, setCopiedKey] = useState("");
  const [products, setProducts] = useState<{ id: string; name: string; category?: string | null }[]>([]);
  const [saveProductId, setSaveProductId] = useState("");
  const [saveCookieToo, setSaveCookieToo] = useState(true);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");

  useEffect(() => {
    api("products")
      .then((d) => {
        const list = (d?.rows ?? d?.products ?? []) as { id: string; name: string; category?: string | null }[];
        setProducts(list);
        const nf = list.find((p) => /netflix/i.test(`${p.name} ${p.category ?? ""}`));
        setSaveProductId((nf ?? list[0])?.id ?? "");
      })
      .catch(() => {});
  }, [api]);

  async function copyValue(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? "" : cur)), 1800);
    } catch {
      setErr("Clipboard blocked by browser — select and copy manually.");
    }
  }

  async function handlePaste() {
    setErr("");
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) setCookieText(txt);
    } catch {
      setErr("Clipboard access blocked — paste directly using Ctrl+V / Cmd+V.");
    }
  }

  function handleFile(file: File) {
    setErr("");
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setCookieText(reader.result);
    };
    reader.onerror = () => setErr("Failed to read cookie file.");
    reader.readAsText(file);
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!cookieText.trim() || busy) return;
    setBusy(true);
    setErr("");
    setSaveMsg("");
    try {
      const submittedCookie = cookieText;
      const d = await api("nftoken/generate", { cookieText: submittedCookie });
      const entry: GeneratedItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        token: d.token,
        loginUrl: d.loginUrl,
        expiresUnix: d.expiresUnix ?? null,
        expiresIso: d.expiresIso ?? null,
        detectedKeys: Array.isArray(d.detectedKeys) ? d.detectedKeys : [],
        rawCookie: submittedCookie,
        createdAt: new Date().toISOString(),
      };
      setResult(entry);
      setHistory((prev) => [entry, ...prev].slice(0, 15));
    } catch (e: unknown) {
      setErr((e as Error)?.message || "Failed to generate NFToken.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveToStock() {
    if (!result || !saveProductId || saveBusy) return;
    setSaveBusy(true);
    setErr("");
    setSaveMsg("");
    try {
      await api("stock/add", {
        productId: saveProductId,
        nfTokenUrl: result.loginUrl,
        ...(saveCookieToo ? { nfCookie: result.rawCookie } : {}),
        allowDuplicates: false,
      });
      const prodName = products.find((p) => p.id === saveProductId)?.name || "product";
      setSaveMsg(`Saved to "${prodName}" stock! Customers can open NFToken + netflix.com/tv2 in My Inventory.`);
    } catch (e: unknown) {
      setErr((e as Error)?.message || "Could not save item to stock.");
    } finally {
      setSaveBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white">Netflix NFToken Generator</h1>
          <p className="mt-0.5 text-xs text-[#a1a1aa]">
            Convert Netflix cookies (<code className="font-mono">NetflixId</code>, Netscape <code className="font-mono">.txt</code>, or Cookie-Editor JSON) into an instant <code className="font-mono">?nftoken=</code> login URL.
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        {/* INPUT CARD */}
        <form onSubmit={handleGenerate} className={`${card} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold">
              <KeyRound className="h-4 w-4 text-[#2d79f3]" />
              Paste Cookie Input
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={handlePaste} className={`${ghost} inline-flex items-center gap-1.5 text-xs`}>
                <ClipboardPaste className="h-3.5 w-3.5" /> Paste
              </button>
              <label className={`${ghost} inline-flex cursor-pointer items-center gap-1.5 text-xs`}>
                <Upload className="h-3.5 w-3.5" /> Upload .txt / .json
                <input
                  type="file"
                  accept=".txt,.json,text/plain,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFile(file);
                    e.target.value = "";
                  }}
                />
              </label>
              {cookieText && (
                <button
                  type="button"
                  onClick={() => {
                    setCookieText("");
                    setErr("");
                  }}
                  className={`${ghost} inline-flex items-center gap-1 text-xs`}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Clear
                </button>
              )}
            </div>
          </div>

          <textarea
            rows={9}
            value={cookieText}
            onChange={(e) => setCookieText(e.target.value)}
            placeholder={
              "Paste any supported format:\n1) NetflixId=v%3D3...; SecureNetflixId=...;\n2) Netscape cookies.txt lines\n3) Cookie-Editor JSON array or { \"NetflixId\": \"...\" }"
            }
            spellCheck={false}
            className={`${inp} w-full font-mono text-xs leading-relaxed`}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-[#6b7280]">
              Cookies are processed securely on demand and never stored in logs.
            </span>
            <button
              type="submit"
              disabled={busy || !cookieText.trim()}
              className={`${btn} inline-flex items-center gap-2`}
            >
              <Sparkles className="h-4 w-4" />
              {busy ? "Generating Link…" : "Generate NFToken Link"}
            </button>
          </div>

          {err && (
            <p role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {err}
            </p>
          )}
        </form>

        {/* OUTPUT CARD */}
        <div className={`${card} flex flex-col justify-between space-y-4`}>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">Generated Login Link</h2>
              {result && (
                <span className="rounded-full border border-emerald-200 bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  {formatRemaining(result.expiresIso)}
                </span>
              )}
            </div>

            {!result ? (
              <div className="rounded-[14px] border border-dashed border-[#ecedec] bg-[#f8f9fa] p-6 text-center text-xs text-[#6b7280]">
                Paste your Netflix cookie on the left and click <strong>Generate NFToken Link</strong> to create a direct one-click login URL.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-[12px] border border-[#ecedec] bg-[#f8f9fa] p-3">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#6b7280]">
                    <span>Direct Login URL</span>
                    <span>{result.expiresIso ? `Expires: ${new Date(result.expiresIso).toLocaleString()}` : ""}</span>
                  </div>
                  <p className="select-all break-all font-mono text-xs text-[#151717]">{result.loginUrl}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => copyValue("url", result.loginUrl)}
                      className={`${btn} inline-flex items-center gap-1.5 text-xs`}
                    >
                      {copiedKey === "url" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedKey === "url" ? "Copied URL" : "Copy Login URL"}
                    </button>
                    <a
                      href={result.loginUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${ghost} inline-flex items-center gap-1.5 text-xs`}
                    >
                      Open Link <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>

                <div className="rounded-[12px] border border-[#ecedec] bg-[#f8f9fa] p-3">
                  <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-[#6b7280]">
                    <span>NFToken</span>
                    <button
                      type="button"
                      onClick={() => copyValue("tok", result.token)}
                      className="inline-flex items-center gap-1 text-[#2d79f3] hover:underline"
                    >
                      {copiedKey === "tok" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedKey === "tok" ? "Copied" : "Copy Token"}
                    </button>
                  </div>
                  <p className="select-all break-all font-mono text-[11px] text-[#6b7280]">{result.token}</p>
                </div>

                {result.detectedKeys.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6b7280]">
                    <span>Parsed cookies:</span>
                    {result.detectedKeys.map((k) => (
                      <span
                        key={k}
                        className="rounded-full border border-[#ecedec] bg-[#f8f9fa] px-2 py-0.5 font-mono text-[10.5px] text-[#151717]"
                      >
                        {k} ✓
                      </span>
                    ))}
                  </div>
                )}

                {products.length > 0 && (
                  <div className="space-y-2.5 rounded-[12px] border border-[#ecedec] bg-[#f8f9fa] p-3">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[#151717]">
                      <PackagePlus className="h-3.5 w-3.5 text-[#2d79f3]" />
                      Push to Product Stock (for Customer TV &amp; Browser Login)
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={saveProductId}
                        onChange={(e) => setSaveProductId(e.target.value)}
                        className={`${inp} min-w-[180px] flex-1 text-xs`}
                        aria-label="Target product"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={saveBusy || !saveProductId}
                        onClick={handleSaveToStock}
                        className={`${btn} inline-flex items-center gap-1.5 text-xs`}
                      >
                        <PackagePlus className="h-3.5 w-3.5" />
                        {saveBusy ? "Saving…" : "Save to Stock"}
                      </button>
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#6b7280]">
                      <input
                        type="checkbox"
                        checked={saveCookieToo}
                        onChange={(e) => setSaveCookieToo(e.target.checked)}
                        className="accent-[#2d79f3]"
                      />
                      Keep encrypted cookie attached so customers can refresh expired login links for TV pairing
                    </label>
                    {saveMsg && (
                      <p className="rounded-[8px] border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11.5px] font-medium text-emerald-700">
                        {saveMsg}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Supported Formats Help */}
          <div className="rounded-[12px] border border-[#ecedec] bg-[#f8f9fa] p-3 text-[11.5px] text-[#6b7280]">
            <p className="font-semibold text-[#151717]">Supported Cookie Formats</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li>
                <strong>Raw Header:</strong> <code className="font-mono">NetflixId=...; SecureNetflixId=...</code>
              </li>
              <li>
                <strong>Netscape cookies.txt:</strong> Standard browser cookie export file
              </li>
              <li>
                <strong>JSON Export:</strong> Cookie-Editor array or key-value object
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* RECENT SESSION LINKS */}
      {history.length > 0 && (
        <div className={`${card} space-y-3`}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Recent Links (This Session)</h2>
            <button type="button" onClick={() => setHistory([])} className={`${ghost} text-xs`}>
              Clear History
            </button>
          </div>
          <div className="divide-y divide-[#ecedec]">
            {history.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[#151717]">{item.loginUrl}</p>
                  <p className="mt-0.5 text-[11px] text-[#6b7280]">
                    Generated {new Date(item.createdAt).toLocaleTimeString()} · {formatRemaining(item.expiresIso)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyValue(item.id, item.loginUrl)}
                    className={`${ghost} inline-flex items-center gap-1 text-xs`}
                  >
                    {copiedKey === item.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey === item.id ? "Copied" : "Copy URL"}
                  </button>
                  <a
                    href={item.loginUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${ghost} inline-flex items-center gap-1 text-xs`}
                  >
                    Open <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
