export const DELIVERY_PLACEHOLDERS = [
  { key: "{{product_name}}", label: "Product Name", sample: "Netflix Premium 4K (1 Month)" },
  { key: "{{customer_username}}", label: "Customer Username", sample: "alex_gamer" },
  { key: "{{customer_email}}", label: "Customer Email", sample: "alex@example.com" },
  { key: "{{order_id}}", label: "Order ID", sample: "ORD-8F3A19C2" },
  { key: "{{redeemed_date}}", label: "Redemption Date", sample: "Dec 17, 2026" },
  { key: "{{credentials_email}}", label: "Account Email / Login", sample: "slot4@delivery.kamigames.local" },
  { key: "{{credentials_key}}", label: "License / Access Key", sample: "XXXX-YYYY-ZZZZ-1234" },
] as const;

export type DeliveryContext = {
  productName: string;
  customerUsername: string;
  customerEmail: string;
  orderId: string;
  redeemedDate: string;
  credentialsEmail?: string;
  credentialsKey?: string;
};

function escapeHtml(v: string): string {
  return v
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "h1",
  "h2",
  "h3",
  "ul",
  "ol",
  "li",
  "blockquote",
  "code",
  "pre",
  "a",
  "span",
  "div",
]);

function sanitizeStyle(styleVal: string): string {
  const safeParts: string[] = [];
  for (const decl of styleVal.split(";")) {
    const [propRaw, valRaw] = decl.split(":");
    if (!propRaw || !valRaw) continue;
    const prop = propRaw.trim().toLowerCase();
    const val = valRaw.trim();
    if (prop === "text-align" && /^(left|center|right|justify)$/i.test(val)) {
      safeParts.push(`text-align: ${val.toLowerCase()}`);
    } else if (prop === "color" && /^(#[0-9a-fA-F]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/.test(val)) {
      safeParts.push(`color: ${val}`);
    }
  }
  return safeParts.join("; ");
}

/**
 * Strips dangerous tags/attributes while keeping safe rich-text formatting produced by the editor.
 */
export function sanitizeRichHtml(raw: string): string {
  if (!raw) return "";
  // Remove script/style/iframe/object/svg blocks entirely
  let clean = raw
    .replace(/<\s*(script|style|iframe|object|embed|svg|form|input|button)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|style|iframe|object|embed|svg|form|input|button)[^>]*\/?>/gi, "");

  // Filter tags and attributes
  clean = clean.replace(/<\/?([a-zA-Z0-9]+)(\s+[^>]*)?>/g, (full, tagRaw: string, attrsRaw = "") => {
    const tag = tagRaw.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return "";
    if (full.startsWith("</")) return `</${tag}>`;

    const safeAttrs: string[] = [];
    if (tag === "a") {
      const hrefMatch = attrsRaw.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const href = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? "").trim();
      if (/^(https?:\/\/|mailto:|\/)/i.test(href)) {
        safeAttrs.push(`href="${escapeHtml(href)}"`);
        safeAttrs.push(`target="_blank" rel="noopener noreferrer"`);
      }
    }
    const styleMatch = attrsRaw.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const styleStr = styleMatch?.[1] ?? styleMatch?.[2] ?? "";
    if (styleStr) {
      const cleanStyle = sanitizeStyle(styleStr);
      if (cleanStyle) safeAttrs.push(`style="${cleanStyle}"`);
    }

    const attrOut = safeAttrs.length ? ` ${safeAttrs.join(" ")}` : "";
    return tag === "br" ? "<br />" : `<${tag}${attrOut}>`;
  });

  return clean.trim();
}

export function normalizePlainOrRichToHtml(input: string): string {
  const trimmed = (input ?? "").trim();
  if (!trimmed) return "";
  if (/<[a-z][\s\S]*>/i.test(trimmed)) return sanitizeRichHtml(trimmed);
  return trimmed
    .split(/\r?\n/)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
}

export function interpolatePlaceholders(templateHtml: string, ctx: DeliveryContext): string {
  const clean = normalizePlainOrRichToHtml(templateHtml);
  const map: Record<string, string> = {
    "{{product_name}}": escapeHtml(ctx.productName),
    "{{customer_username}}": escapeHtml(ctx.customerUsername),
    "{{customer_email}}": escapeHtml(ctx.customerEmail),
    "{{order_id}}": escapeHtml(ctx.orderId),
    "{{redeemed_date}}": escapeHtml(ctx.redeemedDate),
    "{{credentials_email}}": escapeHtml(ctx.credentialsEmail || "—"),
    "{{credentials_key}}": escapeHtml(ctx.credentialsKey || "—"),
  };

  return clean.replace(/\{\{[a-z_]+\}\}/g, (token) => map[token] ?? token);
}
