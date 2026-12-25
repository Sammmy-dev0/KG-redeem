const NETFLIX_TOKEN_API_URL = "https://ios.prod.ftl.netflix.com/iosui/user/15.48";

const QUERY_PARAMS: Record<string, string> = {
  appVersion: "15.48.1",
  config:
    '{"gamesInTrailersEnabled":"false","isTrailersEvidenceEnabled":"false","cdsMyListSortEnabled":"true","kidsBillboardEnabled":"true","addHorizontalBoxArtToVideoSummariesEnabled":"false","skOverlayTestEnabled":"false","homeFeedTestTVMovieListsEnabled":"false","baselineOnIpadEnabled":"true","trailersVideoIdLoggingFixEnabled":"true","postPlayPreviewsEnabled":"false","bypassContextualAssetsEnabled":"false","roarEnabled":"false","useSeason1AltLabelEnabled":"false","disableCDSSearchPaginationSectionKinds":["searchVideoCarousel"],"cdsSearchHorizontalPaginationEnabled":"true","searchPreQueryGamesEnabled":"true","kidsMyListEnabled":"true","billboardEnabled":"true","useCDSGalleryEnabled":"true","contentWarningEnabled":"true","videosInPopularGamesEnabled":"true","avifFormatEnabled":"false","sharksEnabled":"true"}',
  device_type: "NFAPPL-02-",
  esn: "NFAPPL-02-IPHONE8%3D1-PXA-02026U9VV5O8AUKEAEO8PUJETCGDD4PQRI9DEB3MDLEMD0EACM4CS78LMD334MN3MQ3NMJ8SU9O9MVGS6BJCURM1PH1MUTGDPF4S4200",
  idiom: "phone",
  iosVersion: "15.8.5",
  isTablet: "false",
  languages: "en-US",
  locale: "en-US",
  maxDeviceWidth: "375",
  model: "saget",
  modelType: "IPHONE8-1",
  odpAware: "true",
  path: '["account","token","default"]',
  pathFormat: "graph",
  pixelDensity: "2.0",
  progressive: "false",
  responseFormat: "json",
};

const BASE_HEADERS: Record<string, string> = {
  "User-Agent": "Argo/15.48.1 (iPhone; iOS 15.8.5; Scale/2.00)",
  "x-netflix.request.attempt": "1",
  "x-netflix.request.client.user.guid": "A4CS633D7VCBPE2GPK2HL4EKOE",
  "x-netflix.context.profile-guid": "A4CS633D7VCBPE2GPK2HL4EKOE",
  "x-netflix.request.routing": '{"path":"/nq/mobile/nqios/~15.48.0/user","control_tag":"iosui_argo"}',
  "x-netflix.context.app-version": "15.48.1",
  "x-netflix.argo.translated": "true",
  "x-netflix.context.form-factor": "phone",
  "x-netflix.context.sdk-version": "2012.4",
  "x-netflix.client.appversion": "15.48.1",
  "x-netflix.context.max-device-width": "375",
  "x-netflix.context.ab-tests": "",
  "x-netflix.tracing.cl.useractionid": "4DC655F2-9C3C-4343-8229-CA1B003C3053",
  "x-netflix.client.type": "argo",
  "x-netflix.client.ftl.esn":
    "NFAPPL-02-IPHONE8=1-PXA-02026U9VV5O8AUKEAEO8PUJETCGDD4PQRI9DEB3MDLEMD0EACM4CS78LMD334MN3MQ3NMJ8SU9O9MVGS6BJCURM1PH1MUTGDPF4S4200",
  "x-netflix.context.locales": "en-US",
  "x-netflix.context.top-level-uuid": "90AFE39F-ADF1-4D8A-B33E-528730990FE3",
  "x-netflix.client.iosversion": "15.8.5",
  "accept-language": "en-US;q=1",
  "x-netflix.argo.abtests": "",
  "x-netflix.context.os-version": "15.8.5",
  "x-netflix.request.client.context": '{"appState":"foreground"}',
  "x-netflix.context.ui-flavor": "argo",
  "x-netflix.argo.nfnsm": "9",
  "x-netflix.context.pixel-density": "2.0",
  "x-netflix.request.toplevel.uuid": "90AFE39F-ADF1-4D8A-B33E-528730990FE3",
  "x-netflix.request.client.timezoneid": "Asia/Dhaka",
};

export const COOKIE_KEYS = ["NetflixId", "SecureNetflixId", "nfvdid", "OptanonConsent"] as const;
export const REQUIRED_COOKIE = "NetflixId";

function decodeCookieValue(value: string): string {
  if (value.includes("%")) {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return value;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Parse Netscape cookies.txt, JSON array/object exports, or raw `NetflixId=...` header strings. */
export function extractCookieDict(rawText: string): Record<string, string> {
  const cookieDict: Record<string, string> = {};
  const text = (rawText ?? "").trim();
  if (!text) return cookieDict;

  // 1. Netscape format (tab-separated, 7+ fields: name at index 5, value at index 6)
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split("\t");
    if (parts.length >= 7 && parts[5] && parts[6] !== undefined) {
      if ((COOKIE_KEYS as readonly string[]).includes(parts[5])) {
        cookieDict[parts[5]] = decodeCookieValue(parts[6]);
      }
    }
  }

  // 2. JSON export (Cookie-Editor array, flat dict, or { cookies: [...] })
  let parsedJson: unknown = null;
  try {
    parsedJson = JSON.parse(text);
  } catch {
    parsedJson = null;
  }

  if (Array.isArray(parsedJson)) {
    for (const item of parsedJson) {
      if (!item || typeof item !== "object") continue;
      const name = (item as { name?: unknown }).name;
      const value = (item as { value?: unknown }).value;
      if (typeof name === "string" && (COOKIE_KEYS as readonly string[]).includes(name) && typeof value === "string") {
        cookieDict[name] = decodeCookieValue(value);
      }
    }
  } else if (parsedJson && typeof parsedJson === "object") {
    const obj = parsedJson as Record<string, unknown>;
    if (COOKIE_KEYS.some((k) => k in obj)) {
      for (const key of COOKIE_KEYS) {
        const val = obj[key];
        if (typeof val === "string" && val) {
          cookieDict[key] = decodeCookieValue(val);
        }
      }
    } else if (Array.isArray(obj.cookies)) {
      for (const item of obj.cookies) {
        if (!item || typeof item !== "object") continue;
        const name = (item as { name?: unknown }).name;
        const value = (item as { value?: unknown }).value;
        if (
          typeof name === "string" &&
          (COOKIE_KEYS as readonly string[]).includes(name) &&
          typeof value === "string"
        ) {
          cookieDict[name] = decodeCookieValue(value);
        }
      }
    }
  }

  // 3. Raw HTTP Cookie header or inline key=value pairs
  for (const key of COOKIE_KEYS) {
    if (cookieDict[key]) continue;
    const regex = new RegExp(`(?<!\\w)${escapeRegExp(key)}=([^;,\\s]+)`);
    const match = text.match(regex);
    if (match?.[1]) {
      cookieDict[key] = decodeCookieValue(match[1]);
    }
  }

  return cookieDict;
}

export function buildNfTokenLink(token: string): string {
  const clean = /%[0-9a-f]{2}/i.test(token) ? decodeCookieValue(token) : token;
  return `https://netflix.com/?nftoken=${encodeURIComponent(clean)}`;
}

/** Normalizes NFToken URLs with safely encoded +, /, and = characters (uses /unsupported on Mobile so browsers open first instead of jumping straight into the Netflix app). */
export function formatDeviceNfTokenUrl(rawUrl: string, target?: "pc" | "mobile"): string {
  const s = (rawUrl ?? "").trim();
  if (!s) return s;
  const match = s.match(/^https?:\/\/(?:www\.)?netflix\.com(?:\/[^?]*)?\?nftoken=([^\s&#]+)/i);
  if (!match) return s;
  const rawToken = match[1];
  const decoded = /%[0-9a-f]{2}/i.test(rawToken) ? decodeCookieValue(rawToken) : rawToken;
  const path = target === "mobile" ? "/unsupported" : "/";
  return `https://www.netflix.com${path}?nftoken=${encodeURIComponent(decoded)}`;
}

export type NetflixPlanTier = "premium" | "standard" | "basic" | "unknown";
export type PlanDetectionSource = "Account Page" | "Filename Tag" | "No plan info";

export type NfTokenResult = {
  token: string;
  loginUrl: string;
  expiresUnix: number | null;
  expiresIso: string | null;
  detectedKeys: string[];
  planTier?: NetflixPlanTier;
  planSource?: PlanDetectionSource;
};

/** Detects Netflix plan tier from filename or source label tags like [Premium], [4K], [Standard], [Basic]. */
export function detectPlanFromTag(label?: string | null): NetflixPlanTier | null {
  const s = (label ?? "").trim();
  if (!s) return null;
  if (/(?:^|[\s[\]()._-])(premium|uhd|4k)(?:$|[\s[\]()._-])/i.test(s)) return "premium";
  if (/(?:^|[\s[\]()._-])(standard|fhd|1080p)(?:$|[\s[\]()._-])/i.test(s)) return "standard";
  if (/(?:^|[\s[\]()._-])(basic|mobile|720p)(?:$|[\s[\]()._-])/i.test(s)) return "basic";
  return null;
}

function classifyPlanString(raw: string): NetflixPlanTier | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (s.includes("premium") || s.includes("ultra") || s.includes("4k") || s.includes("uhd")) return "premium";
  if (s.includes("standard") || s.includes("fhd") || s.includes("1080")) return "standard";
  if (s.includes("basic") || s.includes("mobile") || s.includes("720")) return "basic";
  return null;
}

/**
 * Extracts subscription plan tier from dedicated Netflix account metadata fields in /YourAccount HTML
 * without matching generic marketing copy elsewhere on the page.
 */
export function detectPlanFromHtml(html: string): NetflixPlanTier | null {
  if (!html) return null;

  const jsonPatterns = [
    /"(?:localizedPlanName|planName|currentPlanName|planDescription)"\s*:\s*"([^"]{2,80})"/gi,
    /"videoQuality"\s*:\s*"([^"]{2,40})"/gi,
    /data-uia=["']plan-(?:label|name|title)["'][^>]*>\s*([^<]{2,80})\s*</gi,
  ];

  for (const re of jsonPatterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const hit = classifyPlanString(m[1]);
      if (hit) return hit;
    }
  }

  const streamsMatch = html.match(/"maxStreams"\s*:\s*(\d+)/i);
  if (streamsMatch) {
    const streams = Number(streamsMatch[1]);
    if (streams >= 4) return "premium";
    if (streams === 2) return "standard";
    if (streams === 1) return "basic";
  }

  return null;
}

export async function detectNetflixPlanTier(
  cookieDict: Record<string, string>,
  label?: string
): Promise<{ planTier: NetflixPlanTier; planSource: PlanDetectionSource }> {
  const netflixId = cookieDict[REQUIRED_COOKIE];
  if (netflixId) {
    try {
      const cookieParts = [`NetflixId=${netflixId}`];
      if (cookieDict.SecureNetflixId) {
        cookieParts.push(`SecureNetflixId=${cookieDict.SecureNetflixId}`);
      }
      const res = await fetch("https://www.netflix.com/YourAccount", {
        method: "GET",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
          Cookie: cookieParts.join("; "),
        },
        redirect: "manual",
        signal: AbortSignal.timeout(8_000),
        cache: "no-store",
      });

      if (res.ok) {
        const html = await res.text().catch(() => "");
        const detected = detectPlanFromHtml(html);
        if (detected) {
          return { planTier: detected, planSource: "Account Page" };
        }
      }
    } catch {
      // Fall back to filename tag cleanly on timeout or block
    }
  }

  const tagTier = detectPlanFromTag(label);
  if (tagTier) {
    return { planTier: tagTier, planSource: "Filename Tag" };
  }

  return { planTier: "unknown", planSource: "No plan info" };
}

export async function fetchNfToken(cookieDict: Record<string, string>): Promise<NfTokenResult> {
  const netflixId = cookieDict[REQUIRED_COOKIE];
  if (!netflixId) {
    throw new Error(`Missing required cookie: ${REQUIRED_COOKIE}`);
  }

  const url = new URL(NETFLIX_TOKEN_API_URL);
  for (const [k, v] of Object.entries(QUERY_PARAMS)) {
    url.searchParams.set(k, v);
  }

  const headers: Record<string, string> = {
    ...BASE_HEADERS,
    Cookie: `NetflixId=${netflixId}`,
  };

  const res = await fetch(url.toString(), {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Netflix API returned HTTP ${res.status}. Check if the cookie is valid and unexpired.`);
  }

  const data = (await res.json().catch(() => null)) as {
    value?: { account?: { token?: { default?: { token?: unknown; expires?: unknown } } } };
  } | null;

  const tokenData = data?.value?.account?.token?.default;
  const token = typeof tokenData?.token === "string" ? tokenData.token : "";
  if (!token) {
    throw new Error("No NFToken found in Netflix response (cookie may be expired or logged out).");
  }

  let expiresUnix: number | null = null;
  if (typeof tokenData?.expires === "number" && Number.isFinite(tokenData.expires)) {
    expiresUnix =
      String(Math.trunc(tokenData.expires)).length === 13
        ? Math.floor(tokenData.expires / 1000)
        : Math.trunc(tokenData.expires);
  }

  return {
    token,
    loginUrl: buildNfTokenLink(token),
    expiresUnix,
    expiresIso: expiresUnix ? new Date(expiresUnix * 1000).toISOString() : null,
    detectedKeys: Object.keys(cookieDict),
  };
}

export async function generateNfTokenFromRaw(
  rawText: string,
  options?: { detectPlan?: boolean; label?: string }
): Promise<NfTokenResult> {
  const cookieDict = extractCookieDict(rawText);
  if (Object.keys(cookieDict).length === 0) {
    throw new Error("No valid Netflix cookies found. Paste NetflixId=..., Netscape cookies.txt, or JSON cookies.");
  }
  const tokenRes = await fetchNfToken(cookieDict);
  if (options?.detectPlan) {
    const planInfo = await detectNetflixPlanTier(cookieDict, options.label);
    return { ...tokenRes, ...planInfo };
  }
  return tokenRes;
}

export type BulkCookieEntry = {
  id: string;
  label: string;
  rawText: string;
};

/** Splits pasted text containing multiple NetflixId lines, divider blocks, or JSON cookie entries. */
export function parseBulkCookieInput(rawText: string): BulkCookieEntry[] {
  const text = (rawText ?? "").trim();
  if (!text) return [];

  // 1. Check JSON first
  if (text.startsWith("[") || text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        // Cookie-Editor export array: [{ name, value }, ...] -> single account
        if (parsed.some((x) => x && typeof x === "object" && "name" in x && "value" in x)) {
          return [{ id: "json-1", label: "Pasted JSON Cookie", rawText: text }];
        }
        // Array of per-account objects: [{ NetflixId: "..." }, { cookies: [...] }]
        const out: BulkCookieEntry[] = [];
        parsed.forEach((item, idx) => {
          if (item && typeof item === "object") {
            out.push({
              id: `json-${idx + 1}`,
              label: `JSON Account #${idx + 1}`,
              rawText: JSON.stringify(item),
            });
          }
        });
        if (out.length > 0) return out;
      } else if (parsed && typeof parsed === "object") {
        return [{ id: "json-1", label: "Pasted JSON Cookie", rawText: text }];
      }
    } catch {
      // Not valid single JSON — fall through to line/block splitting
    }
  }

  // 2. Split explicit divider blocks (--- or ===) if present
  const dividerBlocks = text
    .split(/\r?\n\s*(?:-{3,}|={3,})\s*\r?\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (dividerBlocks.length > 1) {
    return dividerBlocks.map((block, idx) => ({
      id: `block-${idx + 1}`,
      label: `Block #${idx + 1}`,
      rawText: block,
    }));
  }

  // 3. Check blank-line separated Netscape / multi-line cookie blocks
  const blankBlocks = text
    .split(/\r?\n\s*\r?\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blankBlocks.length > 1 && blankBlocks.every((b) => /NetflixId/i.test(b))) {
    const out: BulkCookieEntry[] = [];
    blankBlocks.forEach((block, bIdx) => {
      const linesWithId = block
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("#") && /NetflixId=/i.test(l));
      if (linesWithId.length > 1 && !linesWithId[0].includes("\t")) {
        linesWithId.forEach((l, lIdx) => {
          out.push({
            id: `b${bIdx + 1}-l${lIdx + 1}`,
            label: `Line ${out.length + 1}`,
            rawText: l,
          });
        });
      } else {
        out.push({
          id: `block-${bIdx + 1}`,
          label: `Block #${bIdx + 1}`,
          rawText: block,
        });
      }
    });
    return out;
  }

  // 4. Single block with multiple lines each containing `NetflixId=` (raw cookie per line)
  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

  const netIdLines = rawLines.filter((l) => !l.includes("\t") && /(?:^|[;\s,])NetflixId=/i.test(l));
  if (netIdLines.length > 1) {
    return netIdLines.map((line, idx) => ({
      id: `line-${idx + 1}`,
      label: `Line ${idx + 1}`,
      rawText: line,
    }));
  }

  // 5. Fallback: treat entire text as 1 cookie entry (e.g. one Netscape cookies.txt file)
  return [{ id: "single-1", label: "Pasted Cookie", rawText: text }];
}

const NFTOKEN_URL_RE = /https?:\/\/(?:www\.)?netflix\.com\/\?nftoken=[^\s"'<>]+/i;

/** Sanitizes credentials for customer responses so raw Netflix cookies are never leaked. */
export function inspectNfTokenCredentials(
  credentials: {
    email?: string;
    username?: string;
    password?: string;
    accessKey?: string;
    nfCookie?: string;
    nfTokenUrl?: string;
    notes?: string;
    raw?: string;
  },
  productMeta?: { name?: string | null; category?: string | null }
) {
  const rawCookie = (credentials.nfCookie ?? "").trim();
  const rawHasCookie = /(?:^|[;\s])NetflixId=/i.test(credentials.raw ?? "");
  const cookieSource = rawCookie || (rawHasCookie ? (credentials.raw ?? "").trim() : "");

  const explicitUrl = (credentials.nfTokenUrl ?? "").trim();
  const accessKeyMatch = (credentials.accessKey ?? "").match(NFTOKEN_URL_RE)?.[0] ?? "";
  const rawUrlMatch = (credentials.raw ?? "").match(NFTOKEN_URL_RE)?.[0] ?? "";
  const nfTokenUrl =
    (NFTOKEN_URL_RE.test(explicitUrl) ? explicitUrl : "") || accessKeyMatch || rawUrlMatch || null;

  const isNetflixProduct = /netflix/i.test(`${productMeta?.name ?? ""} ${productMeta?.category ?? ""}`);
  const safeCredentials = {
    ...credentials,
    nfCookie: undefined,
    raw: rawHasCookie ? "[Netflix Session Linked — Use TV / Device Login]" : credentials.raw,
  };

  return {
    safeCredentials,
    cookieSource,
    nfTokenUrl,
    canRefreshNfToken: Boolean(cookieSource),
    hasTvLogin: Boolean(nfTokenUrl || cookieSource || isNetflixProduct),
  };
}
