import { z } from "zod";
import type { Pool, PoolClient } from "pg";

export const SUPPORT_STATUSES = [
  "open",
  "in_progress",
  "waiting_customer",
  "resolved",
  "closed",
] as const;

export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

export const SUPPORT_STATUS_LABELS: Record<SupportStatus, string> = {
  open: "Open",
  in_progress: "In Progress",
  waiting_customer: "Waiting for Customer",
  resolved: "Resolved",
  closed: "Closed",
};

export const SUPPORT_CATEGORIES = [
  "Key Redemption",
  "Product Issue",
  "Account Replacement",
  "Login Problem",
  "Technical Issue",
  "Payment Issue",
  "Other",
] as const;

export const CLOSED_TICKET_MESSAGE =
  "Your issue has been resolved and this ticket is closed. If this was a mistake, please create a new ticket.";

export const OWNER_DISPLAY_NAME = "SAM (Owner)";

const ALLOWED_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf"]);
export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_MSG = 5;

export const attachmentInputSchema = z.object({
  name: z.string().min(1).max(160).optional(),
  dataUrl: z.string().min(10).max(3_200_000),
});

export type ParsedAttachment = {
  mime: string;
  data: Buffer;
  filename: string | null;
};

/** Validates data URLs for PNG, JPEG/JPG, WebP, or PDF up to 2 MB per file. */
export function parseAttachmentDataUrl(dataUrl: string, filename?: string | null): ParsedAttachment {
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/);
  if (!m || !ALLOWED_MIMES.has(m[1])) {
    throw new Error("Attachments must be PNG, JPG, JPEG, WEBP, or PDF files.");
  }
  const data = Buffer.from(m[2], "base64");
  if (data.length === 0 || data.length > MAX_ATTACHMENT_BYTES) {
    throw new Error("Each attachment must be under 2 MB.");
  }
  const cleanName = filename ? filename.replace(/[\r\n/\\]+/g, "_").slice(0, 140) : null;
  return { mime: m[1], data, filename: cleanName };
}

/** Collects attachments from either the new `attachments` array or legacy `screenshotDataUrl`. */
export function parseAttachmentsInput(
  attachments?: Array<{ name?: string; dataUrl: string }> | null,
  legacyScreenshot?: string | null
): ParsedAttachment[] {
  const out: ParsedAttachment[] = [];
  if (attachments && attachments.length > 0) {
    if (attachments.length > MAX_ATTACHMENTS_PER_MSG) {
      throw new Error(`Maximum ${MAX_ATTACHMENTS_PER_MSG} attachments allowed per message.`);
    }
    for (const a of attachments) {
      out.push(parseAttachmentDataUrl(a.dataUrl, a.name));
    }
    return out;
  }
  if (legacyScreenshot) {
    out.push(parseAttachmentDataUrl(legacyScreenshot, "attachment"));
  }
  return out;
}

/** Persists uploaded assets and links them to a support message. */
export async function saveMessageAttachments(
  db: Pool | PoolClient,
  messageId: string,
  files: ParsedAttachment[]
): Promise<string | null> {
  let firstId: string | null = null;
  for (const f of files) {
    const {
      rows: [asset],
    } = await db.query(`INSERT INTO uploaded_assets (mime_type, data) VALUES ($1, $2) RETURNING id`, [
      f.mime,
      f.data,
    ]);
    if (!firstId) firstId = asset.id;
    await db.query(
      `INSERT INTO support_message_attachments (message_id, asset_id, filename) VALUES ($1, $2, $3)
       ON CONFLICT (message_id, asset_id) DO NOTHING`,
      [messageId, asset.id, f.filename]
    );
  }
  if (firstId) {
    await db.query(`UPDATE support_messages SET attachment_id = $2 WHERE id = $1 AND attachment_id IS NULL`, [
      messageId,
      firstId,
    ]);
  }
  return firstId;
}

/** Fetches ordered ticket messages with attachment metadata, preserving legacy single attachments. */
export async function fetchTicketMessages(db: Pool | PoolClient, ticketId: string) {
  const { rows: msgs } = await db.query(
    `SELECT id, sender_type, sender_id, author_name, body, attachment_id, created_at
       FROM support_messages
      WHERE ticket_id = $1
      ORDER BY created_at ASC`,
    [ticketId]
  );

  if (msgs.length === 0) return [];

  const { rows: joins } = await db.query(
    `SELECT sma.message_id, sma.asset_id AS id, sma.filename, a.mime_type
       FROM support_message_attachments sma
       JOIN uploaded_assets a ON a.id = sma.asset_id
       JOIN support_messages sm ON sm.id = sma.message_id
      WHERE sm.ticket_id = $1
      ORDER BY sma.created_at ASC`,
    [ticketId]
  );

  const byMsg = new Map<string, Array<{ id: string; filename: string | null; mime_type: string }>>();
  for (const j of joins) {
    const list = byMsg.get(j.message_id) ?? [];
    list.push({ id: j.id, filename: j.filename, mime_type: j.mime_type });
    byMsg.set(j.message_id, list);
  }

  return msgs.map((m) => {
    const list = byMsg.get(m.id) ?? [];
    if (list.length === 0 && m.attachment_id) {
      list.push({ id: m.attachment_id, filename: "attachment", mime_type: "image/png" });
    }
    return {
      id: m.id,
      sender_type: m.sender_type,
      author_name:
        m.author_name ?? (m.sender_type === "admin" ? OWNER_DISPLAY_NAME : undefined),
      body: m.body,
      attachment_id: m.attachment_id,
      attachments: list,
      created_at: m.created_at,
    };
  });
}

export function getAdminAuthorLabel(admin: { role: string; email: string }): string {
  if (admin.role === "owner") return OWNER_DISPLAY_NAME;
  const local = admin.email.split("@")[0] || "Support";
  return `${local} (${admin.role})`;
}
