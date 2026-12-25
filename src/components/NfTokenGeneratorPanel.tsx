"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  Check,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  FolderUp,
  KeyRound,
  PackagePlus,
  QrCode,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
} from "lucide-react";
import {
  parseBulkCookieInput,
  type NetflixPlanTier,
  type PlanDetectionSource,
} from "@/lib/nftoken";

type AdminApiFn = (path: string, body?: unknown) => Promise<any>;
type TierFilter = "all_valid" | NetflixPlanTier | "dead";

type GeneratedItem = {
  id: string;
  label?: string;
  token: string;
  loginUrl: string;
  expiresUnix: number | null;
  expiresIso: string | null;
  detectedKeys: string[];
  planTier?: NetflixPlanTier;
  planSource?: PlanDetectionSource;
  rawCookie: string;
  createdAt: string;
};

type BulkQueueRow = {
  id: string;
  label: string;
  rawCookie: string;
  ok: boolean;
  loginUrl?: string;
  token?: string;
  expiresIso?: string | null;
  planTier?: NetflixPlanTier;
  planSource?: PlanDetectionSource;
  error?: string;
};

const TIER_BADGES: Record<NetflixPlanTier, { label: string; cls: string }> = {
  premium: { label: "PREMIUM", cls: "border-amber-200 bg-amber-100 text-amber-800" },
  standard: { label: "STANDARD", cls: "border-blue-200 bg-blue-100 text-blue-800" },
  basic: { label: "BASIC", cls: "border-purple-400/35 bg-purple-500/15 text-purple-400" },
  unknown: { label: "UNKNOWN", cls: "border-zinc-200 bg-zinc-100 text-zinc-700" },
};

type QrTarget = {
  label: string;
  url: string;
  dataUrl: string;
} | null;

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
  const [mode, setMode] = useState<"bulk" | "single">("bulk");

  // Shared product & stock preferences
  const [products, setProducts] = useState<{ id: string; name: string; category?: string | null }[]>([]);
  const [saveProductId, setSaveProductId] = useState("");
  const [keepCookies, setKeepCookies] = useState(true);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [detectPlan, setDetectPlan] = useState(true);
  const [autoPushValid, setAutoPushValid] = useState(false);
  const [autoPushTier, setAutoPushTier] = useState<"all_valid" | NetflixPlanTier>("premium");

  // Single mode state
  const [cookieText, setCookieText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<GeneratedItem | null>(null);
  const [history, setHistory] = useState<GeneratedItem[]>([]);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");

  // Bulk mode state
  const [uploadedFiles, setUploadedFiles] = useState<{ id: string; label: string; rawText: string }[]>([]);
  const [bulkPaste, setBulkPaste] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkTotal, setBulkTotal] = useState(0);
  const [bulkChecked, setBulkChecked] = useState(0);
  const [bulkResults, setBulkResults] = useState<BulkQueueRow[]>([]);
  const [bulkErr, setBulkErr] = useState("");
  const [bulkStockBusy, setBulkStockBusy] = useState(false);
  const [bulkStockMsg, setBulkStockMsg] = useState("");
  const [tierFilter, setTierFilter] = useState<TierFilter>("all_valid");

  // UI helpers
  const [copiedKey, setCopiedKey] = useState("");
  const [qrTarget, setQrTarget] = useState<QrTarget>(null);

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

  async function openQrModal(label: string, url: string) {
    try {
      const dataUrl = await QRCode.toDataURL(url, {
        width: 240,
        margin: 2,
        color: { dark: "#09090b", light: "#ffffff" },
      });
      setQrTarget({ label, url, dataUrl });
    } catch {
      setErr("Could not render QR code.");
    }
  }

  /* ------------------ SINGLE MODE HANDLERS ------------------ */
  async function handlePasteSingle() {
    setErr("");
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) setCookieText(txt);
    } catch {
      setErr("Clipboard access blocked — paste directly using Ctrl+V / Cmd+V.");
    }
  }

  function handleFileSingle(file: File) {
    setErr("");
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setCookieText(reader.result);
    };
    reader.onerror = () => setErr("Failed to read cookie file.");
    reader.readAsText(file);
  }

  async function handleGenerateSingle(e: React.FormEvent) {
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

  async function handleSaveSingleToStock() {
    if (!result || !saveProductId || saveBusy) return;
    setSaveBusy(true);
    setErr("");
    setSaveMsg("");
    try {
      await api("stock/add", {
        productId: saveProductId,
        nfTokenUrl: result.loginUrl,
        ...(keepCookies ? { nfCookie: result.rawCookie } : {}),
        allowDuplicates: !skipDuplicates,
      });
      const prodName = products.find((p) => p.id === saveProductId)?.name || "product";
      setSaveMsg(`Saved to "${prodName}" stock! Customers can open NFToken + Login TV in My Inventory.`);
    } catch (e: unknown) {
      setErr((e as Error)?.message || "Could not save item to stock.");
    } finally {
      setSaveBusy(false);
    }
  }

  /* ------------------ BULK MODE HANDLERS ------------------ */
  async function ingestFiles(fileList: FileList | File[]) {
    setBulkErr("");
    const arr = Array.from(fileList).slice(0, 200);
    const loaded = await Promise.all(
      arr.map(async (f, idx) => ({
        id: `file-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        label: f.name,
        rawText: await f.text(),
      }))
    );
    setUploadedFiles((prev) => [...prev, ...loaded]);
  }

  const parsedPasteEntries = useMemo(() => parseBulkCookieInput(bulkPaste), [bulkPaste]);
  const queuedCount = uploadedFiles.length + parsedPasteEntries.length;

  const validBulkRows = useMemo(() => bulkResults.filter((r) => r.ok && r.loginUrl), [bulkResults]);
  const deadBulkCount = useMemo(() => bulkResults.filter((r) => !r.ok).length, [bulkResults]);

  const tierCounts = useMemo(() => {
    const counts: Record<TierFilter, number> = {
      all_valid: 0,
      premium: 0,
      standard: 0,
      basic: 0,
      unknown: 0,
      dead: 0,
    };
    for (const r of bulkResults) {
      if (!r.ok) {
        counts.dead++;
      } else {
        counts.all_valid++;
        const t = r.planTier ?? "unknown";
        counts[t]++;
      }
    }
    return counts;
  }, [bulkResults]);

  const visibleBulkRows = useMemo(() => {
    if (tierFilter === "dead") return bulkResults.filter((r) => !r.ok);
    if (tierFilter === "all_valid") return bulkResults.filter((r) => r.ok);
    return bulkResults.filter((r) => r.ok && (r.planTier ?? "unknown") === tierFilter);
  }, [bulkResults, tierFilter]);

  const visibleValidRows = useMemo(
    () => visibleBulkRows.filter((r) => r.ok && r.loginUrl),
    [visibleBulkRows]
  );

  async function pushValidRowsToStock(rowsToPush: BulkQueueRow[], filterTag?: string) {
    const valid = rowsToPush.filter((r) => r.ok && r.loginUrl);
    if (!valid.length || !saveProductId) return;
    setBulkStockBusy(true);
    setBulkErr("");
    setBulkStockMsg("");
    try {
      const res = await api("nftoken/bulk-stock", {
        productId: saveProductId,
        skipDuplicates,
        keepCookies,
        tierLabel: filterTag,
        entries: valid.map((v) => ({
          nfTokenUrl: v.loginUrl!,
          ...(keepCookies ? { nfCookie: v.rawCookie } : {}),
        })),
      });
      const prodName = products.find((p) => p.id === saveProductId)?.name || "product";
      setBulkStockMsg(
        `Added ${res.added}${filterTag ? ` ${filterTag}` : ""} item(s) to "${prodName}" stock!${
          res.skippedDuplicates ? ` (${res.skippedDuplicates} duplicate(s) skipped)` : ""
        }`
      );
    } catch (e: unknown) {
      setBulkErr((e as Error)?.message || "Could not push items to stock.");
    } finally {
      setBulkStockBusy(false);
    }
  }

  async function handleRunBulk() {
    if (bulkBusy) return;
    const queue = [
      ...uploadedFiles.map((f) => ({ id: f.id, label: f.label, cookieText: f.rawText })),
      ...parsedPasteEntries.map((p, idx) => ({
        id: `${p.id}-${idx}`,
        label: p.label,
        cookieText: p.rawText,
      })),
    ];
    if (!queue.length) {
      setBulkErr("Drop cookie files or paste at least one cookie above.");
      return;
    }

    setBulkBusy(true);
    setBulkErr("");
    setBulkStockMsg("");
    setBulkTotal(queue.length);
    setBulkChecked(0);
    setBulkResults([]);

    const accumulated: BulkQueueRow[] = [];
    const CHUNK_SIZE = 8;

    try {
      for (let i = 0; i < queue.length; i += CHUNK_SIZE) {
        const chunk = queue.slice(i, i + CHUNK_SIZE);
        const res = await api("nftoken/generate-batch", { detectPlan, items: chunk });
        const rows: BulkQueueRow[] = (res?.results ?? []).map((r: any, idx: number) => {
          const orig = chunk[idx];
          return {
            id: r.id || orig?.id || `${i + idx}`,
            label: r.label || orig?.label || `Item ${i + idx + 1}`,
            rawCookie: orig?.cookieText ?? "",
            ok: Boolean(r.ok),
            loginUrl: r.loginUrl,
            token: r.token,
            expiresIso: r.expiresIso ?? null,
            planTier: r.planTier,
            planSource: r.planSource,
            error: r.error,
          };
        });
        accumulated.push(...rows);
        setBulkResults([...accumulated]);
        setBulkChecked(accumulated.length);
      }

      if (autoPushValid && saveProductId) {
        const targetRows =
          detectPlan && autoPushTier !== "all_valid"
            ? accumulated.filter((r) => r.ok && r.loginUrl && (r.planTier ?? "unknown") === autoPushTier)
            : accumulated.filter((r) => r.ok && r.loginUrl);
        if (targetRows.length > 0) {
          await pushValidRowsToStock(targetRows, detectPlan ? autoPushTier : "all");
        }
      }
    } catch (e: unknown) {
      setBulkErr((e as Error)?.message || "Batch check failed partway through.");
    } finally {
      setBulkBusy(false);
    }
  }

  function exportFilteredTxt() {
    if (!visibleValidRows.length) return;
    const text = visibleValidRows
      .map((r) => `${r.loginUrl}  # ${r.planTier ? `[${r.planTier.toUpperCase()}] ` : ""}${r.label}`)
      .join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nftoken-${tierFilter}-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const pct = bulkTotal > 0 ? Math.min(100, Math.round((bulkChecked / bulkTotal) * 100)) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white">Netflix NFToken Generator</h1>
          <p className="mt-0.5 text-xs text-[#a1a1aa]">
            Check cookies in bulk, inspect QR codes, and add all valid NFToken accounts to product stock in one click.
          </p>
        </div>

        <div className="inline-flex rounded-[12px] border border-white/15 bg-black/30 p-1 text-xs">
          <button
            type="button"
            onClick={() => setMode("bulk")}
            className={`inline-flex items-center gap-1.5 rounded-[9px] px-3.5 py-2 font-semibold transition ${
              mode === "bulk" ? "bg-white text-[#151717] shadow-sm" : "text-[#a1a1aa] hover:text-white"
            }`}
          >
            <Zap className="h-3.5 w-3.5" /> Bulk Auto-Check &amp; Stock
          </button>
          <button
            type="button"
            onClick={() => setMode("single")}
            className={`inline-flex items-center gap-1.5 rounded-[9px] px-3.5 py-2 font-semibold transition ${
              mode === "single" ? "bg-white text-[#151717] shadow-sm" : "text-[#a1a1aa] hover:text-white"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" /> Single Cookie
          </button>
        </div>
      </div>

      {mode === "bulk" ? (
        <div className="grid gap-6 lg:grid-cols-[0.95fr_1.15fr]">
          {/* LEFT: BULK COOKIE INPUT + TARGET STOCK OPTIONS */}
          <div className={`${card} space-y-4`}>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (e.dataTransfer.files?.length) void ingestFiles(e.dataTransfer.files);
              }}
              className={`rounded-[14px] border-[1.5px] border-dashed p-5 text-center transition ${
                dragActive ? "border-[#2d79f3] bg-[#2d79f3]/10" : "border-[#ecedec] bg-[#f8f9fa]"
              }`}
            >
              <FolderUp className="mx-auto mb-2 h-6 w-6 text-[#2d79f3]" />
              <p className="text-sm font-semibold text-[#151717]">Drop multiple cookie files (.txt / .json)</p>
              <p className="mt-0.5 text-[11.5px] text-[#6b7280]">
                Select 10, 50, or 100 Netscape / Cookie-Editor files at once
              </p>
              <label className={`${ghost} mt-3 inline-flex cursor-pointer items-center gap-1.5 text-xs`}>
                <Upload className="h-3.5 w-3.5" /> Choose Files
                <input
                  type="file"
                  multiple
                  accept=".txt,.json,text/plain,application/json"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) void ingestFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>

              {uploadedFiles.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs">
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
                    {uploadedFiles.length} file(s) queued
                  </span>
                  <button
                    type="button"
                    onClick={() => setUploadedFiles([])}
                    className="text-xs font-medium text-red-600 hover:underline"
                  >
                    Remove files
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#6b7280]">
                Or paste multiple cookies (one <code className="font-mono">NetflixId=...</code> per line or blocks separated by <code className="font-mono">---</code>)
              </label>
              <textarea
                rows={6}
                value={bulkPaste}
                onChange={(e) => setBulkPaste(e.target.value)}
                placeholder={
                  "NetflixId=v%3D3...; SecureNetflixId=...;\nNetflixId=v%3D3...; SecureNetflixId=...;\nNetflixId=v%3D3...; SecureNetflixId=...;"
                }
                spellCheck={false}
                className={`${inp} w-full font-mono text-xs leading-relaxed`}
              />
            </div>

            {products.length > 0 && (
              <div className="space-y-2.5 rounded-[12px] border border-[#ecedec] bg-[#f8f9fa] p-3.5">
                <label className="block text-xs font-semibold text-[#151717]">
                  Target Product for 1-Click Stock Import
                  <select
                    value={saveProductId}
                    onChange={(e) => setSaveProductId(e.target.value)}
                    className={`${inp} mt-1.5 w-full text-xs`}
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-[11.5px] font-semibold text-[#151717]">
                  <input
                    type="checkbox"
                    checked={detectPlan}
                    onChange={(e) => setDetectPlan(e.target.checked)}
                    className="accent-[#2d79f3]"
                  />
                  Detect Plan Tier (Premium / Standard / Basic)
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-[#6b7280]">
                  <input
                    type="checkbox"
                    checked={keepCookies}
                    onChange={(e) => setKeepCookies(e.target.checked)}
                    className="accent-[#2d79f3]"
                  />
                  Keep encrypted cookie attached (enables customer &quot;Get a new login&quot;)
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-[#6b7280]">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                    className="accent-[#2d79f3]"
                  />
                  Skip duplicates already in stock
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2 text-[11.5px] font-semibold text-[#151717]">
                    <input
                      type="checkbox"
                      checked={autoPushValid}
                      onChange={(e) => setAutoPushValid(e.target.checked)}
                      className="accent-[#2d79f3]"
                    />
                    Auto-add after check:
                  </label>
                  <select
                    value={autoPushTier}
                    disabled={!autoPushValid || !detectPlan}
                    onChange={(e) => setAutoPushTier(e.target.value as "all_valid" | NetflixPlanTier)}
                    className={`${inp} py-1 text-[11px] disabled:opacity-50`}
                    aria-label="Auto-add tier"
                  >
                    <option value="premium">Premium Only</option>
                    <option value="standard">Standard Only</option>
                    <option value="basic">Basic Only</option>
                    <option value="all_valid">All Valid</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkBusy || queuedCount === 0}
                onClick={handleRunBulk}
                className={`${btn} inline-flex flex-1 items-center justify-center gap-2`}
              >
                <Zap className="h-4 w-4" />
                {bulkBusy
                  ? `Checking ${bulkChecked}/${bulkTotal}…`
                  : `Check & Generate All (${queuedCount})`}
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => {
                  setUploadedFiles([]);
                  setBulkPaste("");
                  setBulkResults([]);
                  setBulkTotal(0);
                  setBulkChecked(0);
                  setBulkErr("");
                  setBulkStockMsg("");
                }}
                className={`${ghost} inline-flex items-center gap-1 text-xs`}
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear
              </button>
            </div>

            {bulkErr && (
              <p role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {bulkErr}
              </p>
            )}
          </div>

          {/* RIGHT: BATCH RESULTS QUEUE + 1-CLICK BULK PUSH + QR */}
          <div className={`${card} flex flex-col space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="rounded-full border border-[#ecedec] bg-[#f8f9fa] px-2.5 py-1 font-semibold text-[#151717]">
                  {bulkTotal > 0 ? `${bulkChecked}/${bulkTotal} Checked` : "Ready"}
                </span>
                <span className="rounded-full border border-emerald-200 bg-emerald-100 px-2.5 py-1 font-semibold text-emerald-800">
                  {validBulkRows.length} Valid ✓
                </span>
                <span className="rounded-full border border-red-200 bg-red-100 px-2.5 py-1 font-semibold text-red-800">
                  {deadBulkCount} Dead ✗
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {visibleValidRows.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => copyValue("bulk-all", visibleValidRows.map((r) => r.loginUrl!).join("\n"))}
                      className={`${ghost} inline-flex items-center gap-1 text-xs`}
                    >
                      {copiedKey === "bulk-all" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedKey === "bulk-all" ? "Copied" : `Copy (${visibleValidRows.length})`}
                    </button>
                    <button
                      type="button"
                      onClick={exportFilteredTxt}
                      className={`${ghost} inline-flex items-center gap-1 text-xs`}
                    >
                      <Download className="h-3.5 w-3.5" /> Export .txt
                    </button>
                    {products.length > 0 && (
                      <button
                        type="button"
                        disabled={bulkBusy || bulkStockBusy || !saveProductId}
                        onClick={() =>
                          pushValidRowsToStock(
                            visibleValidRows,
                            tierFilter === "all_valid" ? "all" : tierFilter
                          )
                        }
                        className={`${btn} inline-flex items-center gap-1.5 text-xs`}
                      >
                        <PackagePlus className="h-3.5 w-3.5" />
                        {bulkStockBusy
                          ? "Adding…"
                          : tierFilter === "all_valid"
                            ? `Add All Valid (${visibleValidRows.length}) to Stock`
                            : `Add ${tierFilter.charAt(0).toUpperCase() + tierFilter.slice(1)} Only (${visibleValidRows.length}) to Stock`}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {bulkResults.length > 0 && (
              <div className="flex flex-wrap gap-1.5 rounded-[12px] border border-[#ecedec] bg-[#f8f9fa] p-2">
                {(
                  [
                    { id: "all_valid", label: "All Valid" },
                    { id: "premium", label: "Premium" },
                    { id: "standard", label: "Standard" },
                    { id: "basic", label: "Basic" },
                    { id: "unknown", label: "Unknown" },
                    { id: "dead", label: "Dead" },
                  ] as { id: TierFilter; label: string }[]
                ).map((t) => {
                  const active = tierFilter === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTierFilter(t.id)}
                      className={`rounded-full border px-3 py-1 text-[11.5px] font-semibold transition ${
                        active
                          ? "border-[#151717] bg-[#151717] text-white"
                          : "border-[#ecedec] bg-white text-[#6b7280] hover:border-[#2d79f3]"
                      }`}
                    >
                      {t.label} ({tierCounts[t.id]})
                    </button>
                  );
                })}
              </div>
            )}

            {bulkTotal > 0 && (
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#f4f5f7]">
                <div
                  className="h-full bg-[#2d79f3] transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
            )}

            {bulkStockMsg && (
              <p className="rounded-[10px] border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
                {bulkStockMsg}
              </p>
            )}

            {bulkResults.length === 0 ? (
              <div className="flex flex-1 items-center justify-center rounded-[14px] border border-dashed border-[#ecedec] bg-[#f8f9fa] p-8 text-center text-xs text-[#6b7280]">
                Upload cookie files or paste multiple cookies on the left, then click{" "}
                <strong className="mx-1">Check &amp; Generate All</strong> to verify and stock them in seconds.
              </div>
            ) : visibleBulkRows.length === 0 ? (
              <div className="flex flex-1 items-center justify-center rounded-[14px] border border-dashed border-[#ecedec] bg-[#f8f9fa] p-8 text-center text-xs text-[#6b7280]">
                No items in the <strong className="mx-1">{tierFilter}</strong> filter. Switch tabs above to view other results.
              </div>
            ) : (
              <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
                {visibleBulkRows.map((row) => {
                  const tierBadge = row.ok && row.planTier ? TIER_BADGES[row.planTier] : null;
                  return (
                    <div
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 rounded-[12px] border border-[#ecedec] bg-[#f8f9fa] p-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
                              row.ok
                                ? "border-emerald-200 bg-emerald-100 text-emerald-800"
                                : "border-red-200 bg-red-100 text-red-800"
                            }`}
                          >
                            {row.ok ? "Valid ✓" : "Dead ✗"}
                          </span>
                          {tierBadge && (
                            <span className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${tierBadge.cls}`}>
                              {tierBadge.label}
                            </span>
                          )}
                          <span className="truncate font-semibold text-[#151717]">{row.label}</span>
                          {row.ok && row.planSource && (
                            <span className="text-[10.5px] text-[#6b7280]">· {row.planSource}</span>
                          )}
                        </div>
                        <p className={`mt-1 truncate font-mono text-[11px] ${row.ok ? "text-[#6b7280]" : "text-red-600"}`}>
                          {row.ok ? row.loginUrl : row.error}
                        </p>
                      </div>

                      {row.ok && row.loginUrl && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => copyValue(row.id, row.loginUrl!)}
                            className={`${ghost} inline-flex items-center gap-1 px-2.5 py-1 text-[11px]`}
                          >
                            {copiedKey === row.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                            {copiedKey === row.id ? "Copied" : "Copy"}
                          </button>
                          <button
                            type="button"
                            onClick={() => openQrModal(row.label, row.loginUrl!)}
                            className={`${ghost} inline-flex items-center gap-1 px-2.5 py-1 text-[11px]`}
                            title="Show QR Code"
                          >
                            <QrCode className="h-3 w-3" /> QR
                          </button>
                          <a
                            href={row.loginUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`${ghost} inline-flex items-center gap-1 px-2.5 py-1 text-[11px]`}
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* === SINGLE COOKIE MODE (with QR Code added) === */
        <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <form onSubmit={handleGenerateSingle} className={`${card} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-semibold">
                <KeyRound className="h-4 w-4 text-[#2d79f3]" />
                Paste Cookie Input
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={handlePasteSingle} className={`${ghost} inline-flex items-center gap-1.5 text-xs`}>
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
                      if (file) handleFileSingle(file);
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
                  Paste your Netflix cookie on the left and click <strong>Generate NFToken Link</strong> to create a direct login URL.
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
                      <button
                        type="button"
                        onClick={() => openQrModal("Netflix Login URL", result.loginUrl)}
                        className={`${ghost} inline-flex items-center gap-1.5 text-xs`}
                      >
                        <QrCode className="h-3.5 w-3.5" /> QR Code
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

                  {products.length > 0 && (
                    <div className="space-y-2.5 rounded-[12px] border border-[#ecedec] bg-[#f8f9fa] p-3">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-[#151717]">
                        <PackagePlus className="h-3.5 w-3.5 text-[#2d79f3]" />
                        Push to Product Stock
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
                          onClick={handleSaveSingleToStock}
                          className={`${btn} inline-flex items-center gap-1.5 text-xs`}
                        >
                          <PackagePlus className="h-3.5 w-3.5" />
                          {saveBusy ? "Saving…" : "Save to Stock"}
                        </button>
                      </div>
                      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#6b7280]">
                        <input
                          type="checkbox"
                          checked={keepCookies}
                          onChange={(e) => setKeepCookies(e.target.checked)}
                          className="accent-[#2d79f3]"
                        />
                        Keep encrypted cookie attached for customer link refreshes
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
          </div>
        </div>
      )}

      {/* RECENT SESSION LINKS (with QR Code button) */}
      {history.length > 0 && (
        <div className={`${card} space-y-3`}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Recent Single Links (This Session)</h2>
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
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyValue(item.id, item.loginUrl)}
                    className={`${ghost} inline-flex items-center gap-1 text-xs`}
                  >
                    {copiedKey === item.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey === item.id ? "Copied" : "Copy URL"}
                  </button>
                  <button
                    type="button"
                    onClick={() => openQrModal("Netflix Login URL", item.loginUrl)}
                    className={`${ghost} inline-flex items-center gap-1 text-xs`}
                  >
                    <QrCode className="h-3.5 w-3.5" /> QR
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

      {/* QR CODE MODAL (#6) */}
      {qrTarget && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={(e) => e.target === e.currentTarget && setQrTarget(null)}
        >
          <div className={`${card} w-full max-w-sm space-y-4 text-center`}>
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm font-semibold">Scan to Open Netflix Login</strong>
              <button type="button" onClick={() => setQrTarget(null)} className={`${ghost} p-1.5`}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="truncate text-xs text-[#6b7280]">{qrTarget.label}</p>
            <div className="mx-auto inline-block rounded-2xl border border-[#ecedec] bg-white p-3 shadow-sm">
              <img src={qrTarget.dataUrl} alt="NFToken Login QR Code" className="h-52 w-52" />
            </div>
            <p className="break-all font-mono text-[10.5px] text-[#6b7280]">{qrTarget.url}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => copyValue("qr-url", qrTarget.url)}
                className={`${btn} inline-flex items-center gap-1.5 text-xs`}
              >
                {copiedKey === "qr-url" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === "qr-url" ? "Copied URL" : "Copy URL"}
              </button>
              <a
                href={qrTarget.dataUrl}
                download="netflix-login-qr.png"
                className={`${ghost} inline-flex items-center gap-1.5 text-xs`}
              >
                <Download className="h-3.5 w-3.5" /> Save PNG
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
