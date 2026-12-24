import { parsePayload, serializePayload } from "./crypto";

export type ParsedStockRow = {
  rawKey: string;
  serialized: string;
  normalizedForHash: string;
  instructions: string | null;
  expiresAt: string | null;
  notices: string | null;
};

export function normalizePayloadForHash(serialized: string): string {
  const parsed = parsePayload(serialized);
  if (parsed.email || parsed.username || parsed.password || parsed.accessKey || parsed.nfTokenUrl || parsed.nfCookie) {
    return JSON.stringify({
      email: (parsed.email ?? "").trim().toLowerCase(),
      username: (parsed.username ?? "").trim().toLowerCase(),
      password: parsed.password ?? "",
      accessKey: (parsed.accessKey ?? "").trim(),
      nfTokenUrl: (parsed.nfTokenUrl ?? "").trim(),
      nfCookie: (parsed.nfCookie ?? "").trim(),
    });
  }
  return (parsed.raw ?? serialized).trim();
}

/**
 * Parses bulk lines supporting:
 * 1) One key/credential per line: "XXXX-YYYY-ZZZZ" or "user@mail.com:pass123"
 * 2) CSV lines: "payload,instructions,YYYY-MM-DD,notices"
 */
export function parseStockLines(raw: string): {
  uniqueRows: ParsedStockRow[];
  inBatchDuplicates: number;
  invalidLines: string[];
} {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length > 0 && /^(payload|email|key)\b/i.test(lines[0])) {
    lines.shift();
  }

  const seen = new Set<string>();
  const uniqueRows: ParsedStockRow[] = [];
  const invalidLines: string[] = [];
  let inBatchDuplicates = 0;

  for (const line of lines) {
    const cols = line.split(",").map((s) => s.trim());
    const [first, instr, exp, notices] = cols;
    if (!first || first.length > 2000) {
      invalidLines.push(line.slice(0, 50));
      continue;
    }

    let serialized = first;
    if (/^https?:\/\/(?:www\.)?netflix\.com\/\?nftoken=/i.test(first)) {
      serialized = serializePayload({ nfTokenUrl: first });
    } else if (/(?:^|[;\s])NetflixId=/i.test(first) && !first.startsWith("{")) {
      serialized = serializePayload({ nfCookie: first });
    } else if (first.includes(":") && !first.includes(" ") && !first.startsWith("{")) {
      const [em, ...pwParts] = first.split(":");
      if (em.includes("@") && pwParts.length > 0) {
        serialized = serializePayload({ email: em.trim(), password: pwParts.join(":") });
      }
    } else {
      serialized = serializePayload(first);
    }

    const norm = normalizePayloadForHash(serialized);
    if (seen.has(norm)) {
      inBatchDuplicates++;
      continue;
    }
    seen.add(norm);

    uniqueRows.push({
      rawKey: first,
      serialized,
      normalizedForHash: norm,
      instructions: instr || null,
      expiresAt: /^\d{4}-\d{2}-\d{2}$/.test(exp ?? "") ? exp : null,
      notices: notices || null,
    });
  }

  return { uniqueRows, inBatchDuplicates, invalidLines };
}
