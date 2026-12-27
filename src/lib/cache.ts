import * as React from "react";

type CacheEntry = { exp: number; tags: string[]; val: unknown };
const globalForCache = globalThis as unknown as { __kgLocalCache?: Map<string, CacheEntry> };
const localCache = (globalForCache.__kgLocalCache ??= new Map<string, CacheEntry>());

/** Per-request React.cache wrapper with safe fallback outside React Server runtime. */
export function requestMemo<T extends (...args: never[]) => unknown>(fn: T): T {
  const cacheFn = (React as { cache?: <F extends (...a: never[]) => unknown>(f: F) => F }).cache;
  return typeof cacheFn === "function" ? cacheFn(fn) : fn;
}

/**
 * Dual-layer server cache:
 * 1) Ultra-fast in-process short-TTL cache (sub-millisecond hits across warm requests)
 * 2) Next.js Data Cache (unstable_cache) with tag invalidation when not in Vitest
 */
export async function cachedQuery<T>(
  key: string,
  tags: string[],
  revalidateSeconds: number,
  loader: () => Promise<T>
): Promise<T> {
  if (process.env.VITEST) {
    return loader();
  }

  const now = Date.now();
  const hit = localCache.get(key);
  if (hit && hit.exp > now) {
    return hit.val as T;
  }

  let val: T;
  try {
    const { unstable_cache } = await import("next/cache");
    const wrapped = unstable_cache(loader, [key], { revalidate: revalidateSeconds, tags });
    val = await wrapped();
  } catch {
    val = await loader();
  }

  localCache.set(key, {
    exp: now + Math.min(revalidateSeconds, 15) * 1000,
    tags,
    val,
  });
  return val;
}

export async function invalidateCacheTags(...tags: string[]): Promise<void> {
  for (const [k, entry] of localCache.entries()) {
    if (entry.tags.some((t) => tags.includes(t))) {
      localCache.delete(k);
    }
  }
  if (process.env.VITEST) return;
  try {
    const { revalidateTag } = await import("next/cache");
    for (const tag of tags) {
      revalidateTag(tag);
    }
  } catch {
    // Ignore outside Next.js request context
  }
}
