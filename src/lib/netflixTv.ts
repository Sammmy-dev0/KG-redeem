import { randomUUID } from "node:crypto";
import { extractCookieDict } from "./nftoken";

const TV_UA =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36";

const TV_COOKIE_KEYS = ["NetflixId", "SecureNetflixId", "nfvdid"] as const;
const TV2_PERSISTED_QUERY_ID = "62465a62-45fa-4b41-ab09-8e377c3e4f01";
const REQUEST_TIMEOUT_MS = 10_000;

export type TvPairResult =
  | { ok: true; message: string }
  | {
      ok: false;
      reason: "invalid_format" | "missing_cookie" | "expired_cookie" | "invalid_code" | "tv2_failed" | "unknown";
      error: string;
    };

export function normalizeTvCode(raw: string): string | null {
  const digits = (raw ?? "").replace(/[^0-9]/g, "");
  return digits.length === 8 ? digits : null;
}

function unescapeNetflixValue(val: string): string {
  return val
    .replace(/\\x2B/g, "+")
    .replace(/\\x2F/g, "/")
    .replace(/\\x3D/g, "=")
    .replace(/\\\//g, "/");
}

function findTokenMatches(html: string, names: string[]): Array<{ value: string; index: number }> {
  const hits: Array<{ value: string; index: number }> = [];
  for (const name of names) {
    const patterns = [
      new RegExp(`"${name}"\\s*:\\s*"([^"]+)"`, "g"),
      new RegExp(`\\\\"${name}\\\\"\\s*:\\s*\\\\"([^"\\\\]+)\\\\"`, "g"),
    ];
    for (const pat of patterns) {
      let m: RegExpExecArray | null;
      while ((m = pat.exec(html)) !== null) {
        hits.push({ value: m[1], index: m.index });
      }
    }
  }
  hits.sort((a, b) => a.index - b.index);
  return hits;
}

export function extractTv2Tokens(html: string): { serverScreenUpdate: string; serverState: string } | null {
  const updateHits = findTokenMatches(html, ["requestScreenUpdate_serverScreenUpdate", "serverScreenUpdate"]);
  const stateHits = findTokenMatches(html, ["serverState"]);
  if (!updateHits.length || !stateHits.length) return null;

  const firstUpdate = updateHits[0];
  let closestState = stateHits[0];
  let bestDist = Math.abs(closestState.index - firstUpdate.index);
  for (const candidate of stateHits) {
    const dist = Math.abs(candidate.index - firstUpdate.index);
    if (dist < bestDist) {
      bestDist = dist;
      closestState = candidate;
    }
  }

  return {
    serverScreenUpdate: unescapeNetflixValue(firstUpdate.value),
    serverState: unescapeNetflixValue(closestState.value),
  };
}

function formatCookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function mergeResponseCookies(jar: Map<string, string>, headers: Headers): void {
  const anyHeaders = headers as Headers & { getSetCookie?: () => string[] };
  const lines =
    typeof anyHeaders.getSetCookie === "function"
      ? anyHeaders.getSetCookie()
      : headers.get("set-cookie")
      ? [headers.get("set-cookie") as string]
      : [];

  for (const raw of lines) {
    const pair = raw.split(";")[0]?.trim();
    if (!pair) continue;
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (name && value && value.toLowerCase() !== "deleted") {
      jar.set(name, value);
    }
  }
}

async function fetchWithCookieJar(
  jar: Map<string, string>,
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string; maxRedirects?: number },
  fetcher: typeof fetch
): Promise<{ status: number; url: string; text: string }> {
  let currentUrl = url;
  const maxRedirects = init.maxRedirects ?? 5;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const headers: Record<string, string> = {
      "user-agent": TV_UA,
      "accept-language": "en-US,en;q=0.9",
      "sec-ch-ua": '"Chromium";v="137", "Not/A)Brand";v="24"',
      "sec-ch-ua-mobile": "?1",
      "sec-ch-ua-platform": '"Android"',
      ...(init.headers ?? {}),
    };
    const cookieHeader = formatCookieHeader(jar);
    if (cookieHeader) headers.cookie = cookieHeader;

    const res = await fetcher(currentUrl, {
      method: hop === 0 ? init.method ?? "GET" : "GET",
      headers,
      body: hop === 0 ? init.body : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    mergeResponseCookies(jar, res.headers);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (location && hop < maxRedirects) {
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }
    }

    const text = await res.text();
    return { status: res.status, url: currentUrl, text };
  }

  return { status: 0, url: currentUrl, text: "" };
}

/**
 * Validates the Netflix session cookie and activates the Smart TV via Netflix's /tv2 + CLCSScreenUpdate flow.
 */
export async function pairNetflixTvCode(
  rawCookie: string,
  rawCode: string,
  fetcher: typeof fetch = fetch
): Promise<TvPairResult> {
  const code = normalizeTvCode(rawCode);
  if (!code) {
    return {
      ok: false,
      reason: "invalid_format",
      error: "TV code must be exactly 8 digits (e.g. 1234 5678).",
    };
  }

  const extracted = extractCookieDict(rawCookie);
  if (!extracted.NetflixId) {
    return {
      ok: false,
      reason: "missing_cookie",
      error: "This account does not have a valid Netflix cookie attached. Request a replacement account.",
    };
  }

  const jar = new Map<string, string>();
  for (const key of TV_COOKIE_KEYS) {
    if (extracted[key]) jar.set(key, extracted[key]);
  }

  try {
    // 1. Validate cookie session against /browse
    const browseRes = await fetchWithCookieJar(
      jar,
      "https://www.netflix.com/browse",
      { headers: { accept: "text/html" } },
      fetcher
    );
    const browseUrl = browseRes.url.toLowerCase();
    if (
      browseRes.status === 0 ||
      browseRes.status >= 400 ||
      browseUrl.includes("/login") ||
      browseUrl.includes("clearcookies")
    ) {
      return {
        ok: false,
        reason: "expired_cookie",
        error: "Account session expired. Click Get different account to receive a fresh working account.",
      };
    }

    // 2. Fetch /tv2 to obtain serverScreenUpdate & serverState tokens
    const tv2Res = await fetchWithCookieJar(
      jar,
      "https://www.netflix.com/tv2",
      {
        headers: {
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "sec-fetch-dest": "document",
          "sec-fetch-mode": "navigate",
          "sec-fetch-site": "none",
          "sec-fetch-user": "?1",
          "upgrade-insecure-requests": "1",
        },
      },
      fetcher
    );
    if (tv2Res.status !== 200) {
      return {
        ok: false,
        reason: "tv2_failed",
        error: "Could not reach Netflix TV activation page. Please try again in a moment.",
      };
    }

    const tokens = extractTv2Tokens(tv2Res.text);
    if (!tokens) {
      return {
        ok: false,
        reason: "tv2_failed",
        error: "Could not extract TV activation tokens from Netflix. Try Get different account if this persists.",
      };
    }

    // 3. Submit 8-digit rendezvousCode via CLCSScreenUpdate GraphQL mutation
    const refererUrl = `https://www.netflix.com/tv2?serverState=${tokens.serverState}`;
    const payload = {
      operationName: "CLCSScreenUpdate",
      variables: {
        format: "HTML",
        imageFormat: "PNG",
        locale: "en-EG",
        serverScreenUpdate: tokens.serverScreenUpdate,
        serverState: tokens.serverState,
        inputFields: [{ name: "rendezvousCode", value: { stringValue: code } }],
      },
      extensions: {
        persistedQuery: {
          id: TV2_PERSISTED_QUERY_ID,
          version: 102,
        },
      },
    };

    const gqlRes = await fetchWithCookieJar(
      jar,
      "https://www.netflix.com/graphql",
      {
        method: "POST",
        maxRedirects: 0,
        headers: {
          accept: "*/*",
          "content-type": "application/json",
          origin: "https://www.netflix.com",
          referer: refererUrl,
          "x-netflix.context.app-version": "vdb1dbfa6",
          "x-netflix.context.form-factor": "phone",
          "x-netflix.context.from-app": "false",
          "x-netflix.context.hawkins-version": "5.32.0",
          "x-netflix.context.is-android-stub-app": "false",
          "x-netflix.context.is-android-webview": "false",
          "x-netflix.context.is-consumption-only": "false",
          "x-netflix.context.is-inapp-browser": "false",
          "x-netflix.context.is-ios-webview": "false",
          "x-netflix.context.locales": "en-eg",
          "x-netflix.context.operation-name": "CLCSScreenUpdate",
          "x-netflix.context.ui-flavor": "akira",
          "x-netflix.request.attempt": "1",
          "x-netflix.request.clcs.bucket": "high",
          "x-netflix.request.client.context": JSON.stringify({
            appView: "rendezvousCodeEntry",
            action: "Submitted",
            appstate: "foreground",
          }),
          "x-netflix.request.id": randomUUID().replace(/-/g, ""),
          "x-netflix.request.originating.url": refererUrl,
          "x-netflix.request.toplevel.uuid": randomUUID(),
        },
        body: JSON.stringify(payload),
      },
      fetcher
    );

    let gqlJson: { data?: { result?: { status?: string; __typename?: string; screen?: { loggingViewName?: string } } } } = {};
    try {
      gqlJson = JSON.parse(gqlRes.text);
    } catch {
      gqlJson = {};
    }

    const result = gqlJson.data?.result ?? {};
    const sv = (result.screen?.loggingViewName ?? "").toLowerCase();
    const tn = (result.__typename ?? "").toLowerCase();

    if (sv.includes("approved") || sv.includes("success") || tn.includes("screenupdateeffect")) {
      // 4. Finalize TV activation cleanly (best effort)
      await fetchWithCookieJar(
        jar,
        "https://www.netflix.com/loginlinksuccess",
        {
          headers: {
            accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "sec-fetch-dest": "document",
            "sec-fetch-mode": "navigate",
            "sec-fetch-site": "same-origin",
            "sec-fetch-user": "?1",
            "upgrade-insecure-requests": "1",
          },
        },
        fetcher
      ).catch(() => null);

      return {
        ok: true,
        message: `Smart TV paired successfully with code ${code.slice(0, 4)} ${code.slice(4)}! Your TV will sign in shortly.`,
      };
    }

    if (sv === "rendezvouscodeentry") {
      return {
        ok: false,
        reason: "invalid_code",
        error: "Invalid or expired TV code. Generate a fresh 8-digit code on your TV and try again.",
      };
    }

    return {
      ok: false,
      reason: "unknown",
      error: `Could not pair TV right now (status: ${result.status ?? gqlRes.status}). Generate a fresh code and try again.`,
    };
  } catch {
    return {
      ok: false,
      reason: "unknown",
      error: "Connection to Netflix timed out. Please try again in a few seconds.",
    };
  }
}
