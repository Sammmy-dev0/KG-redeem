"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Braces,
  Code,
  Eye,
  EyeOff,
  FileText,
  Italic,
  Link2,
  List,
  ListOrdered,
  Palette,
  Redo2,
  RemoveFormatting,
  Underline,
  Undo2,
} from "lucide-react";
import {
  DELIVERY_PLACEHOLDERS,
  interpolatePlaceholders,
  normalizePlainOrRichToHtml,
  sanitizeRichHtml,
} from "@/lib/delivery";

const TEXT_COLORS = [
  { label: "Default", value: "#f5f7f5" },
  { label: "Emerald", value: "#65d99a" },
  { label: "Sky", value: "#60a5fa" },
  { label: "Amber", value: "#fbbf24" },
  { label: "Rose", value: "#fb7185" },
  { label: "Slate", value: "#151717" },
];

export default function DeliveryInstructionsEditor({
  value,
  onChange,
  productName,
  resetKey,
}: {
  value: string;
  onChange: (html: string) => void;
  productName?: string;
  resetKey?: string | number;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);

  const [showPreview, setShowPreview] = useState(true);
  const [showPlaceholders, setShowPlaceholders] = useState(false);
  const [showColors, setShowColors] = useState(false);
  const [linkPrompt, setLinkPrompt] = useState(false);
  const [linkUrl, setLinkUrl] = useState("https://");
  const [blockTag, setBlockTag] = useState("P");
  const [isEmpty, setIsEmpty] = useState(!value?.trim());

  // Sync DOM only when resetKey changes (e.g., picking a different product or resetting form)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const html = normalizePlainOrRichToHtml(value || "");
    if (el.innerHTML !== html) {
      el.innerHTML = html;
    }
    setIsEmpty(!html || html === "<p></p>" || el.textContent?.trim() === "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const sanitized = sanitizeRichHtml(el.innerHTML);
    setIsEmpty(!sanitized || el.textContent?.trim() === "");
    onChange(sanitized);
  };

  const exec = (cmd: string, arg?: string) => {
    restoreSelection();
    document.execCommand(cmd, false, arg);
    saveSelection();
    emitChange();
  };

  const applyCodeWrap = () => {
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const selectedText = sel.toString() || "code";
    document.execCommand("insertHTML", false, `<code>${selectedText.replace(/</g, "&lt;")}</code>`);
    saveSelection();
    emitChange();
  };

  const insertPlaceholder = (token: string) => {
    restoreSelection();
    document.execCommand("insertText", false, token);
    saveSelection();
    emitChange();
    setShowPlaceholders(false);
  };

  const applyLink = () => {
    const trimmed = linkUrl.trim();
    if (!/^(https?:\/\/|mailto:)/i.test(trimmed)) return;
    restoreSelection();
    document.execCommand("createLink", false, trimmed);
    saveSelection();
    emitChange();
    setLinkPrompt(false);
    setLinkUrl("https://");
  };

  const previewHtml = useMemo(() => {
    if (!value?.trim()) return "";
    return interpolatePlaceholders(value, {
      productName: productName?.trim() || "Premium Gaming Pass",
      customerUsername: "alex_gamer",
      customerEmail: "alex@example.com",
      orderId: "ORD-8F3A19C2",
      redeemedDate: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      credentialsEmail: "slot4@delivery.kamigames.local",
      credentialsKey: "N3TLF4-ON3M0-2346",
    });
  }, [value, productName]);

  const tbBtn =
    "inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#a1a1aa] transition hover:bg-white/10 hover:text-white";

  return (
    <div className="space-y-3 rounded-[14px] border border-[#ecedec] bg-[#fafafa] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6b7280]">
            <FileText className="h-3.5 w-3.5" /> After Purchase
          </p>
          <p className="mt-0.5 text-sm font-semibold text-[#151717]">Delivery Instructions</p>
          <p className="text-xs text-[#6b7280]">
            Shown with delivered credentials in My Inventory. Supports rich text &amp; dynamic customer placeholders.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowPreview((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#ecedec] bg-white px-3 py-1.5 text-xs font-medium text-[#151717] transition hover:border-[#2d79f3]"
        >
          {showPreview ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {showPreview ? "Hide Preview" : "Live Preview"}
        </button>
      </div>

      {/* Rich text editor container */}
      <div className="overflow-visible rounded-[12px] border border-[#2a2d34] bg-[#16181d] text-[#f5f7f5] shadow-sm">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-0.5 border-b border-white/10 px-2 py-1.5">
          <button type="button" title="Undo" className={tbBtn} onClick={() => exec("undo")}>
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Redo" className={tbBtn} onClick={() => exec("redo")}>
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          <span className="mx-1 h-4 w-px bg-white/10" />

          <button type="button" title="Bold" className={tbBtn} onClick={() => exec("bold")}>
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Italic" className={tbBtn} onClick={() => exec("italic")}>
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Underline" className={tbBtn} onClick={() => exec("underline")}>
            <Underline className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Inline Code" className={tbBtn} onClick={applyCodeWrap}>
            <Code className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Insert Link"
            className={tbBtn}
            onClick={() => {
              saveSelection();
              setLinkPrompt((v) => !v);
              setShowColors(false);
              setShowPlaceholders(false);
            }}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>

          {/* Text color picker */}
          <div className="relative">
            <button
              type="button"
              title="Text Color"
              className={tbBtn}
              onClick={() => {
                saveSelection();
                setShowColors((v) => !v);
                setShowPlaceholders(false);
                setLinkPrompt(false);
              }}
            >
              <Palette className="h-3.5 w-3.5" />
            </button>
            {showColors && (
              <div className="absolute left-0 top-9 z-20 flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#1f2229] p-2 shadow-xl">
                {TEXT_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    title={c.label}
                    onClick={() => {
                      exec("foreColor", c.value);
                      setShowColors(false);
                    }}
                    className="h-5 w-5 rounded-full border border-white/25 transition hover:scale-110"
                    style={{ backgroundColor: c.value }}
                  />
                ))}
              </div>
            )}
          </div>

          <button type="button" title="Clear Formatting" className={tbBtn} onClick={() => exec("removeFormat")}>
            <RemoveFormatting className="h-3.5 w-3.5" />
          </button>

          <span className="mx-1 h-4 w-px bg-white/10" />

          <button type="button" title="Align Left" className={tbBtn} onClick={() => exec("justifyLeft")}>
            <AlignLeft className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Align Center" className={tbBtn} onClick={() => exec("justifyCenter")}>
            <AlignCenter className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Align Right" className={tbBtn} onClick={() => exec("justifyRight")}>
            <AlignRight className="h-3.5 w-3.5" />
          </button>

          <span className="mx-1 h-4 w-px bg-white/10" />

          <select
            aria-label="Text format"
            value={blockTag}
            onChange={(e) => {
              const tag = e.target.value;
              setBlockTag(tag);
              exec("formatBlock", tag);
            }}
            className="h-8 rounded-lg border border-white/10 bg-[#1f2229] px-2 text-xs text-white outline-none hover:border-white/25"
          >
            <option value="P">Normal</option>
            <option value="H1">Heading 1</option>
            <option value="H2">Heading 2</option>
            <option value="H3">Heading 3</option>
          </select>

          <button type="button" title="Bullet List" className={tbBtn} onClick={() => exec("insertUnorderedList")}>
            <List className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Numbered List" className={tbBtn} onClick={() => exec("insertOrderedList")}>
            <ListOrdered className="h-3.5 w-3.5" />
          </button>

          {/* Dynamic Placeholder dropdown */}
          <div className="relative ml-auto">
            <button
              type="button"
              onClick={() => {
                saveSelection();
                setShowPlaceholders((v) => !v);
                setShowColors(false);
                setLinkPrompt(false);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#65d99a]/35 bg-[#65d99a]/15 px-2.5 text-xs font-medium text-[#65d99a] transition hover:bg-[#65d99a]/25"
            >
              <Braces className="h-3.5 w-3.5" />
              <span>Insert Variable</span>
            </button>
            {showPlaceholders && (
              <div className="absolute right-0 top-9 z-20 w-64 rounded-xl border border-white/15 bg-[#1f2229] p-1.5 shadow-2xl">
                <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#9ca3af]">
                  Dynamic Placeholders
                </p>
                {DELIVERY_PLACEHOLDERS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => insertPlaceholder(p.key)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-white transition hover:bg-white/10"
                  >
                    <span>{p.label}</span>
                    <code className="rounded bg-black/40 px-1.5 py-0.5 text-[10px] text-[#65d99a]">{p.key}</code>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Inline link bar */}
        {linkPrompt && (
          <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#1c1f26] px-3 py-2 text-xs">
            <span className="text-[#9ca3af]">Link URL:</span>
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://support.example.com"
              className="min-w-0 flex-1 rounded-lg border border-white/15 bg-[#121418] px-2.5 py-1 text-white outline-none focus:border-[#2d79f3]"
            />
            <button
              type="button"
              onClick={applyLink}
              className="rounded-lg bg-[#2d79f3] px-3 py-1 font-medium text-white hover:opacity-90"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={() => setLinkPrompt(false)}
              className="rounded-lg border border-white/10 px-2.5 py-1 text-[#9ca3af] hover:text-white"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Editable surface */}
        <div className="relative">
          {isEmpty && (
            <span className="pointer-events-none absolute left-3.5 top-3 text-sm text-[#71717a]">
              To use this product, follow these instructions...
            </span>
          )}
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={emitChange}
            onBlur={() => {
              saveSelection();
              emitChange();
            }}
            onKeyUp={saveSelection}
            onMouseUp={saveSelection}
            aria-label="Delivery instructions editor"
            className="min-h-[128px] max-h-[300px] overflow-y-auto px-3.5 py-3 text-sm leading-relaxed text-[#f5f7f5] outline-none [&_a]:text-[#65d99a] [&_a]:underline [&_code]:rounded [&_code]:bg-white/10 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h1]:text-lg [&_h1]:font-bold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
          />
        </div>
      </div>

      {/* Quick-insert placeholder pills */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="font-medium text-[#6b7280]">Quick variables:</span>
        {DELIVERY_PLACEHOLDERS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => insertPlaceholder(p.key)}
            className="rounded-full border border-[#ecedec] bg-white px-2.5 py-0.5 font-mono text-[11px] text-[#151717] transition hover:border-[#2d79f3] hover:text-[#2d79f3]"
          >
            {p.key}
          </button>
        ))}
      </div>

      {/* Live Customer Preview */}
      {showPreview && (
        <div className="rounded-[12px] border border-[#193b27] bg-[#071B10] p-4 text-[#F5F7F5]">
          <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider text-[#65D99A]">
            <span>Customer Inventory Preview</span>
            <span className="text-[#A5B5A9] normal-case">Sample placeholders substituted</span>
          </div>
          {previewHtml ? (
            <div
              className="mt-2 space-y-1.5 text-sm leading-relaxed text-white/90 [&_a]:text-[#65D99A] [&_a]:underline [&_code]:rounded [&_code]:bg-white/10 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-sm [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-medium [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          ) : (
            <p className="mt-2 text-xs italic text-[#A5B5A9]">
              No product-wide delivery message yet. Start typing above to preview what customers will see after redeeming a key.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
