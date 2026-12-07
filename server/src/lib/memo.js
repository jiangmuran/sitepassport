// Memoize sub-lookups (RDAP, WHOIS, ipInfo, badge audits) in the Cache API under synthetic keys.
// Outside the Workers runtime (node tests) or when the cache is unavailable, it just calls fn().
// Note: the Cache API is a no-op on *.workers.dev hostnames; it works on custom domains.
const MEMO_ORIGIN = "https://memo.sitepassport.internal/";

function defaultCache() {
  try { return globalThis.caches && globalThis.caches.default; } catch { return null; }
}

// ttlSeconds may be a function of the computed value, e.g. to cache partial failures briefly.
export async function memo(key, ttlSeconds, fn, { fresh = false } = {}) {
  const cache = defaultCache();
  const req = cache ? new Request(MEMO_ORIGIN + key.split("/").map(encodeURIComponent).join("/")) : null;
  if (cache && !fresh) {
    try {
      const hit = await cache.match(req);
      if (hit) return (await hit.json()).v;
    } catch { /* cache miss or unreadable entry: recompute */ }
  }
  const v = await fn();
  // Failed lookups (null/undefined) are not cached so they are retried next time.
  if (cache && v !== null && v !== undefined) {
    try {
      await cache.put(req, new Response(JSON.stringify({ v }), {
        headers: { "content-type": "application/json", "cache-control": `max-age=${typeof ttlSeconds === "function" ? ttlSeconds(v) : ttlSeconds}` },
      }));
    } catch { /* ignore cache write failures */ }
  }
  return v;
}
