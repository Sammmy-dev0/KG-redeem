"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Download,
  Edit3,
  History,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import AdminPagination from "./AdminPagination";

type FlashFn = (fn: () => Promise<string | void>) => void;

type DuplicatePreview = {
  totalNonEmpty: number;
  uniqueCount: number;
  inBatchDuplicates: number;
  existingDuplicates: number;
  netNewCount: number;
  invalidCount: number;
};

type ConfirmDialogState = {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
} | null;

const card = "rounded-[20px] bg-white p-6 text-[#151717] shadow-xl shadow-black/25";
const inp =
  "rounded-[10px] border-[1.5px] border-[#ecedec] bg-white px-3 py-2 text-sm text-[#151717] placeholder:text-[#6b7280] outline-none transition focus:border-[#2d79f3]";
const btn =
  "rounded-[10px] bg-[#151717] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#252727] disabled:opacity-50";
const ghost =
  "rounded-[10px] border border-[#ecedec] bg-white px-3 py-2 text-sm font-medium text-[#151717] transition hover:border-[#2d79f3] disabled:opacity-50";

const STATUS_BADGE: Record<string, string> = {
  available: "bg-emerald-100 text-emerald-800 border-emerald-200",
  assigned: "bg-blue-100 text-blue-800 border-blue-200",
  disabled: "bg-zinc-100 text-zinc-700 border-zinc-200",
  expired: "bg-amber-100 text-amber-800 border-amber-200",
};

const day = (d?: string | null) => (d ? new Date(d).toLocaleDateString() : "—");
const toggleIn = (a: string[], id: string) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]);

async function adminApi(path: string, body?: unknown) {
  const r = await fetch(
    `/api/admin/${path}`,
    body === undefined
      ? { cache: "no-store" }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
  );
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? "Request failed");
  return d;
}

export default function ManageStockPanel({
  products,
  initialProductId,
  modal = false,
  onClose,
  onStockChanged,
}: {
  products: any[];
  initialProductId?: string;
  modal?: boolean;
  onClose?: () => void;
  onStockChanged?: () => void;
}) {
  const [selectedProductId, setSelectedProductId] = useState(initialProductId || products[0]?.id || "");
  useEffect(() => {
    if (initialProductId) setSelectedProductId(initialProductId);
    else if (!selectedProductId && products[0]?.id) setSelectedProductId(products[0].id);
  }, [initialProductId, products, selectedProductId]);

  const activePid = selectedProductId || products[0]?.id || "";

  // Mode: Add (bulk / single) vs Replace
  const [actionTab, setActionTab] = useState<"add" | "replace">("add");
  const [addSubMode, setAddSubMode] = useState<"bulk" | "single">("bulk");
  const [singleType, setSingleType] = useState<"account" | "license">("account");

  // Bulk / Replace textarea & duplicate state
  const [bulkText, setBulkText] = useState("");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [replaceMode, setReplaceMode] = useState<"disable_old" | "delete_unused">("disable_old");
  const [dupInfo, setDupInfo] = useState<DuplicatePreview | null>(null);
  const [checkingDups, setCheckingDups] = useState(false);

  // Single item fields
  const [single, setSingle] = useState({
    email: "",
    password: "",
    accessKey: "",
    nfInput: "",
    instructions: "",
    notices: "",
    expiresAt: "",
  });

  // Table / filter / history state
  const [viewTab, setViewTab] = useState<"items" | "history">("items");
  const [filters, setFilters] = useState({
    product: initialProductId || "",
    status: "",
    q: "",
  });
  useEffect(() => {
    if (initialProductId) setFilters((prev) => ({ ...prev, product: initialProductId }));
  }, [initialProductId]);

  const [stockData, setStockData] = useState<{
    rows: any[];
    summary: any[];
    total?: number;
    page?: number;
    pageSize?: number;
  } | null>(null);
  const [page, setPage] = useState(1);
  const [historyRows, setHistoryRows] = useState<any[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [historySel, setHistorySel] = useState<string[]>([]);
  const [bulkDelScope, setBulkDelScope] = useState<"available" | "disabled" | "expired" | "unused">("available");
  const [bulkDelOrder, setBulkDelOrder] = useState<"oldest" | "newest">("oldest");
  const [customDelQty, setCustomDelQty] = useState("");
  const [editItem, setEditItem] = useState<any | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>(null);
  const [flash, setFlash] = useState<{ ok: boolean; t: string } | null>(null);

  const runFlash: FlashFn = async (fn) => {
    try {
      const msg = await fn();
      setFlash({ ok: true, t: msg || "Done" });
    } catch (e: unknown) {
      setFlash({ ok: false, t: (e as Error).message });
    }
  };

  const loadStock = useCallback(async () => {
    setLoadingList(true);
    try {
      const sp = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
      sp.set("page", String(page));
      sp.set("pageSize", "20");
      const d = await adminApi(`stock?${sp.toString()}`);
      setStockData(d);
    } catch (e: unknown) {
      setFlash({ ok: false, t: (e as Error).message });
    } finally {
      setLoadingList(false);
    }
  }, [filters, page]);

  const loadHistory = useCallback(async () => {
    try {
      const qs = filters.product ? `?product=${encodeURIComponent(filters.product)}` : "";
      const d = await adminApi(`stock/history${qs}`);
      setHistoryRows(d.rows ?? []);
    } catch {
      /* ignore */
    }
  }, [filters.product]);

  useEffect(() => {
    loadStock();
    loadHistory();
  }, [loadStock, loadHistory]);

  // Debounced live duplicate check whenever bulkText or activePid changes
  useEffect(() => {
    if (!activePid || !bulkText.trim()) {
      setDupInfo(null);
      return;
    }
    const timer = setTimeout(async () => {
      setCheckingDups(true);
      try {
        const res = await adminApi("stock/check-duplicates", { productId: activePid, raw: bulkText });
        setDupInfo(res);
      } catch {
        setDupInfo(null);
      } finally {
        setCheckingDups(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [activePid, bulkText]);

  const refreshAll = async () => {
    await Promise.all([loadStock(), loadHistory()]);
    onStockChanged?.();
  };

  const summaries = stockData?.summary ?? [];
  const activeSummary = useMemo(
    () => summaries.find((s) => s.id === activePid) ?? null,
    [summaries, activePid]
  );

  const activeProductObj = useMemo(
    () => products.find((p) => p.id === activePid) ?? null,
    [products, activePid]
  );

  const handleBulkFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setBulkText(reader.result);
    };
    reader.readAsText(file);
  };

  const handleBulkAdd = () =>
    runFlash(async () => {
      const d = await adminApi("stock/bulk", {
        productId: activePid,
        csv: bulkText,
        skipDuplicates,
      });
      setBulkText("");
      setDupInfo(null);
      await refreshAll();
      return `Added ${d.added} item(s)${d.skippedDuplicates ? ` · ${d.skippedDuplicates} duplicate(s) skipped` : ""}`;
    });

  const handleSingleAdd = () =>
    runFlash(async () => {
      const nfTrim = single.nfInput.trim();
      const nfFields = nfTrim
        ? /^https?:\/\/(?:www\.)?netflix\.com\/\?nftoken=/i.test(nfTrim)
          ? { nfTokenUrl: nfTrim }
          : { nfCookie: nfTrim }
        : {};
      await adminApi("stock/add", {
        productId: activePid,
        ...(singleType === "account"
          ? { email: single.email, password: single.password }
          : { accessKey: single.accessKey }),
        ...nfFields,
        instructions: single.instructions,
        notices: single.notices,
        expiresAt: single.expiresAt,
      });
      setSingle({ email: "", password: "", accessKey: "", nfInput: "", instructions: "", notices: "", expiresAt: "" });
      await refreshAll();
      return "Stock item added";
    });

  const requestReplaceConfirm = () => {
    const currentAvail = activeSummary?.available ?? 0;
    const netCount = dupInfo?.uniqueCount ?? bulkText.split(/\r?\n/).filter((l) => l.trim()).length;
    setConfirmDialog({
      title: `Replace stock for ${activeProductObj?.name ?? "product"}?`,
      body: `${currentAvail} currently available item(s) will be ${
        replaceMode === "delete_unused" ? "permanently deleted (only unused)" : "marked disabled"
      }, and ${netCount} valid line(s) will be imported. Sold / assigned stock is never affected.`,
      confirmLabel: "Confirm Replace Stock",
      danger: true,
      onConfirm: () => {
        setConfirmDialog(null);
        runFlash(async () => {
          const d = await adminApi("stock/replace", {
            productId: activePid,
            raw: bulkText,
            skipDuplicates,
            mode: replaceMode,
          });
          setBulkText("");
          setDupInfo(null);
          await refreshAll();
          return `Replaced ${d.retiredCount} old item(s) with ${d.added} new item(s)${
            d.skippedDuplicates ? ` · ${d.skippedDuplicates} duplicate(s) skipped` : ""
          }`;
        });
      },
    });
  };

  const requestBulkDelete = () => {
    if (!sel.length) return;
    setConfirmDialog({
      title: `Delete ${sel.length} selected stock item(s)?`,
      body: "Only unused (available, disabled, or expired) items can be deleted. Sold / assigned items remain protected.",
      confirmLabel: `Delete ${sel.length} item(s)`,
      danger: true,
      onConfirm: () => {
        setConfirmDialog(null);
        runFlash(async () => {
          const d = await adminApi("stock/delete", { ids: sel });
          setSel([]);
          await refreshAll();
          return `Deleted ${d.count} unused stock item(s)`;
        });
      },
    });
  };

  const targetDeletePid = filters.product || activePid;
  const targetDeleteProd = products.find((p) => p.id === targetDeletePid);
  const targetSummary = (stockData?.summary ?? []).find((s: any) => s.id === targetDeletePid);
  const eligibleDeleteCount = targetSummary
    ? bulkDelScope === "available"
      ? Number(targetSummary.available || 0)
      : bulkDelScope === "disabled"
        ? Number(targetSummary.disabled || 0)
        : bulkDelScope === "expired"
          ? Number(targetSummary.expired || 0)
          : Number(targetSummary.available || 0) +
            Number(targetSummary.disabled || 0) +
            Number(targetSummary.expired || 0)
    : 0;

  const requestDeleteByAmount = (requestedQty: number) => {
    if (!targetDeletePid) return;
    if (!Number.isFinite(requestedQty) || requestedQty < 1 || requestedQty > 50000) {
      setFlash({ ok: false, t: "Enter a valid amount between 1 and 50,000." });
      return;
    }
    if (eligibleDeleteCount <= 0) {
      setFlash({
        ok: false,
        t: `No ${bulkDelScope} unused stock available to delete for ${targetDeleteProd?.name ?? "this product"}.`,
      });
      return;
    }
    const actual = Math.min(requestedQty, eligibleDeleteCount);
    setConfirmDialog({
      title: `Delete ${actual.toLocaleString()} unused stock item(s)?`,
      body: `You requested ${requestedQty.toLocaleString()}. Up to ${actual.toLocaleString()} ${bulkDelScope} item(s) (${
        bulkDelOrder === "oldest" ? "oldest first" : "newest first"
      }) will be permanently removed from ${
        targetDeleteProd?.name ?? "this product"
      }. Sold/assigned items remain untouched.`,
      confirmLabel: `Delete ${actual.toLocaleString()} Item(s)`,
      danger: true,
      onConfirm: () => {
        setConfirmDialog(null);
        runFlash(async () => {
          const d = await adminApi("stock/bulk-delete-amount", {
            productId: targetDeletePid,
            amount: requestedQty,
            scope: bulkDelScope,
            order: bulkDelOrder,
          });
          setSel([]);
          setCustomDelQty("");
          setPage(1);
          await refreshAll();
          return `Deleted ${d.count.toLocaleString()} unused stock item(s)`;
        });
      },
    });
  };

  const requestSingleDelete = (row: any) => {
    setConfirmDialog({
      title: "Delete stock item?",
      body: `Item #${row.id.slice(0, 8)} (${row.product}) will be permanently removed from stock.`,
      confirmLabel: "Delete Item",
      danger: true,
      onConfirm: () => {
        setConfirmDialog(null);
        runFlash(async () => {
          await adminApi("stock/delete", { ids: [row.id] });
          await refreshAll();
          return "Stock item removed";
        });
      },
    });
  };

  const requestDeleteHistory = (ids: string[], label?: string) => {
    if (!ids.length) return;
    setConfirmDialog({
      title: ids.length === 1 ? "Delete stock history entry?" : `Delete ${ids.length} stock history entries?`,
      body:
        label ??
        "This removes the selected entry from the stock history log without altering current stock items.",
      confirmLabel: ids.length === 1 ? "Delete Entry" : `Delete ${ids.length} Entries`,
      danger: true,
      onConfirm: () => {
        setConfirmDialog(null);
        runFlash(async () => {
          const d = await adminApi("stock/history/delete", { ids });
          setHistorySel((prev) => prev.filter((id) => !ids.includes(id)));
          await loadHistory();
          return `Deleted ${d.count} stock history ${d.count === 1 ? "entry" : "entries"}`;
        });
      },
    });
  };

  const requestClearHistory = () => {
    if (!historyRows.length) return;
    setConfirmDialog({
      title: filters.product ? "Clear stock history for selected product?" : "Clear all stock history?",
      body: "All visible stock history log entries for this filter will be permanently removed. Current stock items are unaffected.",
      confirmLabel: "Clear History",
      danger: true,
      onConfirm: () => {
        setConfirmDialog(null);
        runFlash(async () => {
          const d = await adminApi("stock/history/delete", {
            clearAll: true,
            productId: filters.product || null,
          });
          setHistorySel([]);
          await loadHistory();
          return `Cleared ${d.count} stock history ${d.count === 1 ? "entry" : "entries"}`;
        });
      },
    });
  };

  const exportUrl = `/api/admin/stock/export?${new URLSearchParams(
    Object.entries(filters).filter(([, v]) => v)
  ).toString()}`;

  const selectableIds = useMemo(
    () => (stockData?.rows ?? []).filter((r) => r.status !== "assigned").map((r) => r.id),
    [stockData]
  );

  const inner = (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-[#151717]">
            <Boxes className="h-5 w-5 text-[#2d79f3]" />
            Manage Stock {activeProductObj ? `For ${activeProductObj.name}` : ""}
          </h2>
          <p className="text-xs text-[#6b7280]">
            Add, replace, edit, audit, and export encrypted stock safely with live duplicate protection.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Target product"
            value={activePid}
            onChange={(e) => {
              const v = e.target.value;
              setSelectedProductId(v);
              setFilters((f) => ({ ...f, product: v }));
            }}
            className={inp}
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <a href={exportUrl} className={`${ghost} inline-flex items-center gap-1.5`}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
          {modal && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close stock manager"
              className="rounded-[10px] border border-[#ecedec] bg-white p-2 text-[#6b7280] hover:text-[#151717]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Selected Product Stock Metrics + Low-Stock Alert */}
      {activeSummary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-[14px] border border-[#ecedec] bg-[#fafafa] p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#6b7280]">Available</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">{activeSummary.available}</p>
          </div>
          <div className="rounded-[14px] border border-[#ecedec] bg-[#fafafa] p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#6b7280]">Sold (Assigned)</p>
            <p className="mt-1 text-2xl font-bold text-[#2d79f3]">{activeSummary.sold}</p>
          </div>
          <div className="rounded-[14px] border border-[#ecedec] bg-[#fafafa] p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#6b7280]">Remaining</p>
            <p className="mt-1 text-2xl font-bold text-[#151717]">{activeSummary.available}</p>
          </div>
          <div className="rounded-[14px] border border-[#ecedec] bg-[#fafafa] p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#6b7280]">Disabled / Expired</p>
            <p className="mt-1 text-2xl font-bold text-[#6b7280]">
              {activeSummary.disabled + activeSummary.expired}
            </p>
          </div>
          <div
            className={`rounded-[14px] border p-3.5 ${
              activeSummary.available === 0
                ? "border-red-200 bg-red-50 text-red-700"
                : activeSummary.available <= (activeSummary.low_stock_threshold ?? 5)
                ? "border-amber-200 bg-amber-50 text-amber-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            <p className="text-[11px] font-medium uppercase tracking-wider">Stock Health</p>
            <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
              {activeSummary.available === 0 ? (
                <>
                  <AlertTriangle className="h-4 w-4 shrink-0" /> Out of stock
                </>
              ) : activeSummary.available <= (activeSummary.low_stock_threshold ?? 5) ? (
                <>
                  <AlertTriangle className="h-4 w-4 shrink-0" /> Low stock (&le;{activeSummary.low_stock_threshold})
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 shrink-0" /> Healthy ({activeSummary.delivery_order?.toUpperCase()})
                </>
              )}
            </p>
          </div>
        </div>
      )}

      {/* + Add / Replace Card (Screenshot 3 style) */}
      <div className="space-y-4 rounded-[16px] border border-[#ecedec] bg-[#16181d] p-5 text-[#f5f7f5]">
        {/* Segmented Add / Replace tabs */}
        <div className="grid grid-cols-2 gap-1.5 rounded-[12px] border border-white/10 bg-[#101216] p-1">
          <button
            type="button"
            onClick={() => setActionTab("add")}
            className={`flex items-center justify-center gap-2 rounded-[9px] py-2 text-sm font-semibold transition ${
              actionTab === "add"
                ? "border border-white/40 bg-[#1d2027] text-white shadow-sm"
                : "text-[#9ca3af] hover:text-white"
            }`}
          >
            <Plus className="h-4 w-4" /> Add
          </button>
          <button
            type="button"
            onClick={() => setActionTab("replace")}
            className={`flex items-center justify-center gap-2 rounded-[9px] py-2 text-sm font-semibold transition ${
              actionTab === "replace"
                ? "border border-amber-400/50 bg-[#1d2027] text-amber-200 shadow-sm"
                : "text-[#9ca3af] hover:text-white"
            }`}
          >
            <RefreshCw className="h-4 w-4" /> Replace
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9ca3af]">
          <span>
            {actionTab === "add"
              ? "Add puts new items at the end of your stock and leaves everything already there alone, so it's safe while the product is selling."
              : "Replace retires current unused available stock and inserts your updated list. Sold / assigned accounts are never deleted or overwritten."}
          </span>
          {actionTab === "add" && (
            <div className="flex gap-1 rounded-lg bg-[#101216] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setAddSubMode("bulk")}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  addSubMode === "bulk" ? "bg-[#2d79f3] text-white" : "text-[#9ca3af] hover:text-white"
                }`}
              >
                Bulk / Key-per-line
              </button>
              <button
                type="button"
                onClick={() => setAddSubMode("single")}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  addSubMode === "single" ? "bg-[#2d79f3] text-white" : "text-[#9ca3af] hover:text-white"
                }`}
              >
                Single Structured Item
              </button>
            </div>
          )}
        </div>

        {actionTab === "add" && addSubMode === "single" ? (
          <div className="space-y-3">
            <div className="flex gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSingleType("account")}
                className={`rounded-lg px-3 py-1.5 font-medium ${
                  singleType === "account" ? "bg-white text-[#151717]" : "border border-white/15 text-[#d4d4d8]"
                }`}
              >
                Account (Email + Password)
              </button>
              <button
                type="button"
                onClick={() => setSingleType("license")}
                className={`rounded-lg px-3 py-1.5 font-medium ${
                  singleType === "license" ? "bg-white text-[#151717]" : "border border-white/15 text-[#d4d4d8]"
                }`}
              >
                License Key / Token
              </button>
            </div>

            {singleType === "account" ? (
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  placeholder="Account email or username"
                  value={single.email}
                  onChange={(e) => setSingle({ ...single, email: e.target.value })}
                  className="rounded-[10px] border border-white/15 bg-[#101216] px-3 py-2 text-sm text-white placeholder:text-[#71717a] outline-none focus:border-[#2d79f3]"
                />
                <input
                  placeholder="Account password"
                  value={single.password}
                  onChange={(e) => setSingle({ ...single, password: e.target.value })}
                  className="rounded-[10px] border border-white/15 bg-[#101216] px-3 py-2 text-sm text-white placeholder:text-[#71717a] outline-none focus:border-[#2d79f3]"
                />
              </div>
            ) : (
              <input
                placeholder="License key or activation token"
                value={single.accessKey}
                onChange={(e) => setSingle({ ...single, accessKey: e.target.value })}
                className="w-full rounded-[10px] border border-white/15 bg-[#101216] px-3 py-2 text-sm text-white placeholder:text-[#71717a] outline-none focus:border-[#2d79f3]"
              />
            )}

            <input
              placeholder="Optional Netflix Cookie (NetflixId=...) or NFToken URL for TV & Browser Login"
              value={single.nfInput}
              onChange={(e) => setSingle({ ...single, nfInput: e.target.value })}
              className="w-full rounded-[10px] border border-white/15 bg-[#101216] px-3 py-2 font-mono text-xs text-white placeholder:font-sans placeholder:text-[#71717a] outline-none focus:border-[#2d79f3]"
            />

            <div className="grid gap-2.5 sm:grid-cols-3">
              <input
                placeholder="Item-specific instructions (optional)"
                value={single.instructions}
                onChange={(e) => setSingle({ ...single, instructions: e.target.value })}
                className="rounded-[10px] border border-white/15 bg-[#101216] px-3 py-2 text-sm text-white placeholder:text-[#71717a] outline-none focus:border-[#2d79f3]"
              />
              <input
                placeholder="Important notice (optional)"
                value={single.notices}
                onChange={(e) => setSingle({ ...single, notices: e.target.value })}
                className="rounded-[10px] border border-white/15 bg-[#101216] px-3 py-2 text-sm text-white placeholder:text-[#71717a] outline-none focus:border-[#2d79f3]"
              />
              <input
                type="date"
                aria-label="Expiration date"
                value={single.expiresAt}
                onChange={(e) => setSingle({ ...single, expiresAt: e.target.value })}
                className="rounded-[10px] border border-white/15 bg-[#101216] px-3 py-2 text-sm text-white outline-none focus:border-[#2d79f3]"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={!activePid}
                onClick={handleSingleAdd}
                className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#4f63e7] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#4053d6] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" /> Add Single Item
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {actionTab === "replace" && (
              <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <span className="font-semibold">Existing available stock handling:</span>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="replaceMode"
                    checked={replaceMode === "disable_old"}
                    onChange={() => setReplaceMode("disable_old")}
                  />
                  Disable old unused stock (keep audit trail)
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="replaceMode"
                    checked={replaceMode === "delete_unused"}
                    onChange={() => setReplaceMode("delete_unused")}
                  />
                  Delete unused stock rows
                </label>
              </div>
            )}

            <textarea
              rows={6}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={
                "Paste one key or account per line, or CSV rows:\nGAME-KEY-1111-2222\nuser1@mail.com:SecretPass123\nuser2@mail.com:Pass456,Change profile PIN,2027-01-01,Do not share"
              }
              className="w-full rounded-[12px] border border-white/15 bg-[#101216] p-3.5 font-mono text-xs text-[#f5f7f5] placeholder:text-[#71717a] outline-none focus:border-[#2d79f3]"
            />

            {/* Live Duplicate Detection Status */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-white/15 bg-[#101216] px-3 py-1.5 text-[#d4d4d8] hover:border-white/30">
                  <Upload className="h-3.5 w-3.5" />
                  Upload CSV / TXT
                  <input
                    type="file"
                    accept=".csv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleBulkFile(f);
                    }}
                  />
                </label>

                <label className="flex cursor-pointer items-center gap-1.5 text-[#d4d4d8]">
                  <input
                    type="checkbox"
                    className="accent-[#65d99a]"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                  />
                  Skip duplicates
                </label>

                {checkingDups && <span className="text-[#9ca3af]">Checking duplicates...</span>}
                {!checkingDups && dupInfo && (
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-[#e4e4e7]">
                    {dupInfo.netNewCount} new ·{" "}
                    {dupInfo.inBatchDuplicates + dupInfo.existingDuplicates > 0 ? (
                      <span className="text-amber-300">
                        {dupInfo.inBatchDuplicates + dupInfo.existingDuplicates} duplicate(s) detected (
                        {dupInfo.inBatchDuplicates} in batch, {dupInfo.existingDuplicates} already in stock)
                      </span>
                    ) : (
                      <span className="text-[#65d99a]">0 duplicates</span>
                    )}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {bulkText.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setBulkText("");
                      setDupInfo(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-[10px] border border-white/15 px-3 py-1.5 text-xs text-[#d4d4d8] hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" /> Clear
                  </button>
                )}

                {actionTab === "add" ? (
                  <button
                    type="button"
                    disabled={!activePid || !bulkText.trim()}
                    onClick={handleBulkAdd}
                    className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#4f63e7] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#4053d6] disabled:opacity-45"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add to Stock
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!activePid || !bulkText.trim()}
                    onClick={requestReplaceConfirm}
                    className="inline-flex items-center gap-1.5 rounded-[10px] bg-amber-500 px-4 py-1.5 text-xs font-semibold text-[#151717] transition hover:bg-amber-400 disabled:opacity-45"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Replace Available Stock
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {flash && (
        <p
          role="status"
          className={`rounded-[10px] px-4 py-2.5 text-sm ${
            flash.ok
              ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {flash.t}
        </p>
      )}

      {/* Inventory vs History Tabs */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ecedec] pb-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setViewTab("items")}
              className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-sm font-medium transition ${
                viewTab === "items" ? "bg-[#151717] text-white" : "text-[#6b7280] hover:text-[#151717]"
              }`}
            >
              <Boxes className="h-4 w-4" /> Stock Items ({(stockData?.total ?? stockData?.rows?.length ?? 0).toLocaleString()})
            </button>
            <button
              type="button"
              onClick={() => setViewTab("history")}
              className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-sm font-medium transition ${
                viewTab === "history" ? "bg-[#151717] text-white" : "text-[#6b7280] hover:text-[#151717]"
              }`}
            >
              <History className="h-4 w-4" /> Stock History ({historyRows.length})
            </button>
          </div>
          <button type="button" onClick={refreshAll} className={`${ghost} text-xs`}>
            Refresh
          </button>
        </div>

        {viewTab === "items" ? (
          <div className="space-y-3">
            {/* Search, Filter & Bulk Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {!modal && (
                <select
                  aria-label="Filter product"
                  value={filters.product}
                  onChange={(e) => {
                    setPage(1);
                    setFilters({ ...filters, product: e.target.value });
                  }}
                  className={inp}
                >
                  <option value="">All products</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Filter status"
                value={filters.status}
                onChange={(e) => {
                  setPage(1);
                  setFilters({ ...filters, status: e.target.value });
                }}
                className={inp}
              >
                <option value="">All statuses</option>
                {["available", "assigned", "disabled", "expired"].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#6b7280]" />
                <input
                  value={filters.q}
                  onChange={(e) => {
                    setPage(1);
                    setFilters({ ...filters, q: e.target.value });
                  }}
                  placeholder="Search ID, product, assigned user, or note..."
                  className={`${inp} w-full pl-9`}
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={!sel.length}
                  onClick={() =>
                    runFlash(async () => {
                      const d = await adminApi("stock/status", { ids: sel, status: "available" });
                      setSel([]);
                      await refreshAll();
                      return `Made ${d.count} item(s) available`;
                    })
                  }
                  className={ghost}
                >
                  Make Available
                </button>
                <button
                  type="button"
                  disabled={!sel.length}
                  onClick={() =>
                    runFlash(async () => {
                      const d = await adminApi("stock/status", { ids: sel, status: "disabled" });
                      setSel([]);
                      await refreshAll();
                      return `Disabled ${d.count} item(s)`;
                    })
                  }
                  className={ghost}
                >
                  Disable
                </button>
                <button
                  type="button"
                  disabled={!sel.length}
                  onClick={() =>
                    runFlash(async () => {
                      const d = await adminApi("stock/status", { ids: sel, status: "expired" });
                      setSel([]);
                      await refreshAll();
                      return `Marked ${d.count} item(s) expired`;
                    })
                  }
                  className={ghost}
                >
                  Mark Expired
                </button>
                <button
                  type="button"
                  disabled={!sel.length}
                  onClick={requestBulkDelete}
                  className={`${ghost} text-red-600`}
                >
                  Delete ({sel.length})
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-[12px] border border-[#ecedec]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#fafafa] text-xs uppercase text-[#6b7280]">
                  <tr>
                    <th className="w-8 p-2.5">
                      <input
                        type="checkbox"
                        aria-label="Select all unused stock"
                        className="accent-[#2d79f3]"
                        checked={
                          selectableIds.length > 0 && selectableIds.every((id) => sel.includes(id))
                        }
                        onChange={(e) => setSel(e.target.checked ? selectableIds : [])}
                      />
                    </th>
                    <th className="p-2.5">ID</th>
                    <th className="p-2.5">Product</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5">Assigned To</th>
                    <th className="p-2.5">Notes / Instr.</th>
                    <th className="p-2.5">Expires</th>
                    <th className="p-2.5">Added</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(stockData?.rows ?? []).map((r: any) => (
                    <tr key={r.id} className="border-t border-[#ecedec] hover:bg-[#fafafa]">
                      <td className="p-2.5">
                        <input
                          type="checkbox"
                          className="accent-[#2d79f3]"
                          checked={sel.includes(r.id)}
                          disabled={r.status === "assigned"}
                          onChange={() => setSel(toggleIn(sel, r.id))}
                        />
                      </td>
                      <td className="p-2.5 font-mono text-xs text-[#6b7280]">{r.id.slice(0, 8)}</td>
                      <td className="p-2.5 font-medium">{r.product}</td>
                      <td className="p-2.5">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${
                            STATUS_BADGE[r.status] ?? "bg-zinc-100 text-zinc-700"
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="p-2.5 text-xs">{r.assigned_to ?? "—"}</td>
                      <td className="max-w-[180px] truncate p-2.5 text-xs text-[#6b7280]">
                        {r.instructions || r.notices || "—"}
                      </td>
                      <td className="p-2.5 text-xs">{day(r.expires_at)}</td>
                      <td className="p-2.5 text-xs">{day(r.created_at)}</td>
                      <td className="space-x-2 p-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            setEditItem({
                              id: r.id,
                              product: r.product,
                              payload: "",
                              instructions: r.instructions ?? "",
                              notices: r.notices ?? "",
                              expiresAt: r.expires_at ? String(r.expires_at).slice(0, 10) : "",
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#2d79f3] hover:underline"
                        >
                          <Edit3 className="h-3 w-3" /> Edit
                        </button>
                        {r.status !== "assigned" && (
                          <button
                            type="button"
                            onClick={() => requestSingleDelete(r)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!loadingList && !(stockData?.rows ?? []).length && (
                <p className="p-6 text-center text-sm text-[#6b7280]">
                  No stock items match these filters yet.
                </p>
              )}
            </div>

            <AdminPagination
              page={page}
              total={stockData?.total ?? 0}
              pageSize={20}
              onPage={setPage}
            />

            {/* Bulk Delete Unused Stock by Amount (100 / 500 / 5,000 / Custom) */}
            <div className="space-y-3 rounded-[16px] border border-red-200 bg-red-50/40 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-red-900">
                    Bulk Delete Unused Stock {targetDeleteProd ? `(${targetDeleteProd.name})` : ""}
                  </h3>
                  <p className="text-xs text-red-700/80">
                    Sold / assigned accounts are protected and never deleted. Only unused stock is removed.
                  </p>
                </div>
                <span className="rounded-full border border-red-200 bg-white px-3 py-1 text-xs font-semibold text-red-700">
                  {eligibleDeleteCount.toLocaleString()} eligible to delete
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="mb-1 block font-medium text-[#3f3f46]">Which unused stock to delete</span>
                  <select
                    value={bulkDelScope}
                    onChange={(e) => setBulkDelScope(e.target.value as any)}
                    className={`${inp} w-full`}
                  >
                    <option value="available">Available only</option>
                    <option value="disabled">Disabled only</option>
                    <option value="expired">Expired only</option>
                    <option value="unused">All unused (Available + Disabled + Expired)</option>
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="mb-1 block font-medium text-[#3f3f46]">Deletion order</span>
                  <select
                    value={bulkDelOrder}
                    onChange={(e) => setBulkDelOrder(e.target.value as any)}
                    className={`${inp} w-full`}
                  >
                    <option value="oldest">Oldest added first (FIFO)</option>
                    <option value="newest">Newest added first (LIFO)</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {[100, 500, 5000].map((qty) => (
                  <button
                    key={qty}
                    type="button"
                    disabled={eligibleDeleteCount === 0}
                    onClick={() => requestDeleteByAmount(qty)}
                    className="rounded-[10px] border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-600 hover:text-white disabled:opacity-40"
                  >
                    Delete {qty.toLocaleString()}
                  </button>
                ))}
                <div className="flex items-center gap-2 sm:ml-auto">
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    value={customDelQty}
                    onChange={(e) => setCustomDelQty(e.target.value)}
                    placeholder="Custom amount..."
                    className={`${inp} w-36`}
                  />
                  <button
                    type="button"
                    disabled={eligibleDeleteCount === 0}
                    onClick={() => requestDeleteByAmount(Number(customDelQty))}
                    className="rounded-[10px] bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-40"
                  >
                    Delete Custom
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[#6b7280]">
                Select log rows to delete or clear history for {filters.product ? "the selected product" : "all products"}.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!historySel.length}
                  onClick={() => requestDeleteHistory(historySel)}
                  className={`${ghost} text-xs text-red-600`}
                >
                  Delete Selected ({historySel.length})
                </button>
                <button
                  type="button"
                  disabled={!historyRows.length}
                  onClick={requestClearHistory}
                  className={`${ghost} text-xs text-red-600`}
                >
                  Clear History
                </button>
              </div>
            </div>
            <div className="overflow-x-auto rounded-[12px] border border-[#ecedec]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#fafafa] text-xs uppercase text-[#6b7280]">
                  <tr>
                    <th className="p-2.5">
                      <input
                        type="checkbox"
                        aria-label="Select all history rows"
                        checked={
                          historyRows.length > 0 &&
                          historyRows.every((h) => historySel.includes(String(h.id)))
                        }
                        onChange={(e) =>
                          setHistorySel(e.target.checked ? historyRows.map((h) => String(h.id)) : [])
                        }
                      />
                    </th>
                    <th className="p-2.5">Time</th>
                    <th className="p-2.5">Product</th>
                    <th className="p-2.5">Action</th>
                    <th className="p-2.5">Delta</th>
                    <th className="p-2.5">Details</th>
                    <th className="p-2.5">Actor</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {historyRows.map((h) => {
                    const hid = String(h.id);
                    return (
                      <tr key={hid} className="border-t border-[#ecedec]">
                        <td className="p-2.5">
                          <input
                            type="checkbox"
                            checked={historySel.includes(hid)}
                            onChange={() =>
                              setHistorySel((prev) =>
                                prev.includes(hid) ? prev.filter((x) => x !== hid) : [...prev, hid]
                              )
                            }
                            aria-label={`Select history ${hid}`}
                          />
                        </td>
                        <td className="p-2.5 text-xs text-[#6b7280] whitespace-nowrap">
                          {new Date(h.created_at).toLocaleString()}
                        </td>
                        <td className="p-2.5 font-medium">{h.product}</td>
                        <td className="p-2.5">
                          <span className="rounded-full bg-[#ecedec] px-2 py-0.5 text-[11px] font-medium capitalize">
                            {String(h.action).replace(/_/g, " ")}
                          </span>
                        </td>
                        <td
                          className={`p-2.5 font-mono text-xs font-semibold ${
                            h.delta > 0 ? "text-emerald-600" : h.delta < 0 ? "text-amber-600" : "text-[#6b7280]"
                          }`}
                        >
                          {h.delta > 0 ? `+${h.delta}` : h.delta}
                        </td>
                        <td className="p-2.5 text-xs text-[#3f3f46]">{h.details ?? "—"}</td>
                        <td className="p-2.5 text-xs text-[#6b7280]">{h.admin_email ?? "System / Customer"}</td>
                        <td className="p-2.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              requestDeleteHistory(
                                [hid],
                                `Delete stock history log for ${h.product} (${String(h.action).replace(/_/g, " ")})?`
                              )
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!historyRows.length && (
                <p className="p-6 text-center text-sm text-[#6b7280]">No stock history recorded yet.</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Edit Item Modal */}
      {editItem && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setEditItem(null)}
        >
          <div className={`${card} w-full max-w-lg space-y-4`} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Edit Stock Item #{editItem.id.slice(0, 8)}</h3>
              <button
                type="button"
                onClick={() => setEditItem(null)}
                className="rounded-lg p-1 text-[#6b7280] hover:text-[#151717]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-3">
              <label className="text-xs font-medium text-[#6b7280]">
                Replace Credentials / Key (leave blank to keep current encrypted value)
                <input
                  className={`${inp} mt-1 w-full`}
                  placeholder="New key or JSON credentials"
                  value={editItem.payload}
                  onChange={(e) => setEditItem({ ...editItem, payload: e.target.value })}
                />
              </label>
              <label className="text-xs font-medium text-[#6b7280]">
                Item Instructions
                <input
                  className={`${inp} mt-1 w-full`}
                  placeholder="Optional item instructions"
                  value={editItem.instructions}
                  onChange={(e) => setEditItem({ ...editItem, instructions: e.target.value })}
                />
              </label>
              <label className="text-xs font-medium text-[#6b7280]">
                Important Notices
                <input
                  className={`${inp} mt-1 w-full`}
                  placeholder="Optional notice shown to customer"
                  value={editItem.notices}
                  onChange={(e) => setEditItem({ ...editItem, notices: e.target.value })}
                />
              </label>
              <label className="text-xs font-medium text-[#6b7280]">
                Expires At
                <input
                  type="date"
                  className={`${inp} mt-1 w-full`}
                  value={editItem.expiresAt}
                  onChange={(e) => setEditItem({ ...editItem, expiresAt: e.target.value })}
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditItem(null)} className={ghost}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  runFlash(async () => {
                    await adminApi("stock/edit", editItem);
                    setEditItem(null);
                    await refreshAll();
                    return "Stock item updated";
                  })
                }
                className={btn}
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog (Replace / Delete) */}
      {confirmDialog && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setConfirmDialog(null)}
        >
          <div className={`${card} w-full max-w-md space-y-4`} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-amber-100 p-2 text-amber-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#151717]">{confirmDialog.title}</h3>
                <p className="mt-1 text-sm text-[#6b7280]">{confirmDialog.body}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDialog(null)} className={ghost}>
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDialog.onConfirm}
                className={`rounded-[10px] px-4 py-2 text-sm font-semibold text-white transition ${
                  confirmDialog.danger ? "bg-red-600 hover:bg-red-700" : "bg-[#151717] hover:bg-[#252727]"
                }`}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (!modal) {
    return (
      <div className="space-y-6">
        {/* Global Product-wise Stock Cards */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {summaries.map((s) => {
            const isLow = s.available <= (s.low_stock_threshold ?? 5);
            const isSelected = s.id === activePid;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSelectedProductId(s.id);
                  setFilters((f) => ({ ...f, product: s.id }));
                }}
                className={`${card} text-left transition ${
                  isSelected ? "ring-2 ring-[#2d79f3]" : "hover:shadow-2xl"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-semibold text-[#151717]">{s.name}</p>
                  {isLow && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        s.available === 0 ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {s.available === 0 ? "Out of stock" : "Low stock"}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-[#6b7280]">
                  <span className={s.available === 0 ? "text-red-600 font-semibold" : "text-emerald-600 font-semibold"}>
                    {s.available} available
                  </span>{" "}
                  · {s.sold} sold · {s.total} total
                </p>
              </button>
            );
          })}
        </div>

        <div className={card}>{inner}</div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`${card} max-h-[92vh] w-full max-w-5xl overflow-y-auto`}
        onClick={(e) => e.stopPropagation()}
      >
        {inner}
      </div>
    </div>
  );
}
