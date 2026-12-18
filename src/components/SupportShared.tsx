"use client";
import React from "react";
import { SUPPORT_STATUS_LABELS, type SupportStatus } from "@/lib/support";

export type LocalAttachment = {
  name: string;
  mimeType: string;
  sizeLabel: string;
  dataUrl: string;
};

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
]);
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_FILES = 5;

export function VipCrownLogo({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      className={`${className} shrink-0 text-yellow-400 drop-shadow-[0_0_8px_rgba(250,204,21,0.85)]`}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-label="VIP"
    >
      <path d="M3 18h18v2H3v-2zm0-2L1 6l6 4 5-6 5 6 6-4-2 10H3z" />
    </svg>
  );
}

/** Shows only the VIP crown icon (no literal "VIP" text) alongside the glowing yellow admin name. */
export function VipAdminBadge({ name = "SAM (Owner)" }: { name?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="inline-flex items-center justify-center rounded-full border border-yellow-400/45 bg-gradient-to-br from-yellow-400/20 to-amber-500/10 p-1 shadow-[0_0_12px_rgba(250,204,21,0.25)]"
        title="Admin"
      >
        <VipCrownLogo className="h-3.5 w-3.5" />
      </span>
      <span className="font-bold text-[#FDE047] [text-shadow:0_0_8px_rgba(250,204,21,0.75),0_0_18px_rgba(234,179,8,0.45)]">
        {name}
      </span>
    </span>
  );
}

const STATUS_BADGE_CLASSES: Record<string, string> = {
  open: "border border-sky-400/25 bg-sky-500/15 text-sky-400",
  in_progress: "border border-amber-500/25 bg-amber-600/20 text-amber-400",
  waiting_customer: "border border-purple-400/25 bg-purple-500/20 text-purple-300",
  resolved: "border border-emerald-500/25 bg-emerald-500/15 text-emerald-400",
  closed: "border border-red-500/25 bg-red-500/15 text-red-400",
};

export function TicketStatusBadge({ status }: { status: string }) {
  const label =
    SUPPORT_STATUS_LABELS[status as SupportStatus] ??
    (status === "pending" ? "Waiting for Customer" : status);
  const cls = STATUS_BADGE_CLASSES[status] ?? STATUS_BADGE_CLASSES.open;
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${cls}`}>
      {label}
    </span>
  );
}

export async function readValidatedAttachments(
  files: FileList | File[],
  existingCount = 0
): Promise<{ valid: LocalAttachment[]; errors: string[] }> {
  const list = Array.from(files);
  const valid: LocalAttachment[] = [];
  const errors: string[] = [];

  for (const file of list) {
    if (existingCount + valid.length >= MAX_FILES) {
      errors.push(`Maximum ${MAX_FILES} attachments allowed per message.`);
      break;
    }
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      errors.push(`${file.name}: Only PNG, JPG, JPEG, WEBP, and PDF files are supported.`);
      continue;
    }
    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      errors.push(`${file.name}: File must be under 2 MB.`);
      continue;
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => (typeof r.result === "string" ? resolve(r.result) : reject(new Error("Read failed")));
      r.onerror = () => reject(new Error("Read failed"));
      r.readAsDataURL(file);
    });
    valid.push({
      name: file.name,
      mimeType: file.type,
      sizeLabel: `${Math.max(1, Math.round(file.size / 1024))} KB`,
      dataUrl,
    });
  }

  return { valid, errors };
}
