// SitePassport server: router, CORS, auth, rate limiting and response cache.
// Every check is passive: TLS handshakes, ordinary GET requests and DNS lookups.
import { VERSION } from "./version.js";
import { CORS, error, json, timingSafeEqual } from "./lib/http.js";
import { memo } from "./lib/memo.js";
import { allowedPorts, isPublicMode, validateBrowserIp, validateTarget } from "./validate.js";
import { geoProvider } from "./geo.js";
import { fullAudit, quickCheck } from "./audit.js";
import { renderBadge } from "./badge.js";

const CACHE_ORIGIN = "https://cache.sitepassport.internal";
const LANGS = new Set(["en", "zh-CN", "de", "es", "pt-BR", "fr", "ja", "ru"]);

class RateLimited extends Error {}

function isAuthorized(request, env) {
  if (!env.AUTH_TOKEN) return true;
  return timingSafeEqual(request.headers.get("authorization") || "", "Bearer " + env.AUTH_TOKEN);
}

// Workers Rate Limiting binding, keyed by client IP. Missing binding = no limit.
async function checkRate(binding, request) {
  if (!binding || typeof binding.limit !== "function") return;
  const key = request.headers.get("cf-connecting-ip") || "unknown";
  let ok = true;
  try { ok = (await binding.limit({ key })).success !== false; } catch { ok = true; }
  if (!ok) throw new RateLimited();
}

// JSON response cache under a synthetic key. The rate limit is only charged on a cache miss.
async function cachedJson(ctx, key, ttl, fresh, compute) {
  let cache = null;
  try { cache = globalThis.caches && caches.default; } catch {}
  const req = new Request(CACHE_ORIGIN + key);
  if (cache && !fresh) {
    try { const hit = await cache.match(req); if (hit) return new Response(hit.body, hit); } catch {}
  }
  const body = await compute();
  const resp = json(body, 200, { "cache-control": `max-age=${ttl}` });
  if (cache) {
    const put = cache.put(req, resp.clone()).catch(() => {});
    if (ctx && ctx.waitUntil) ctx.waitUntil(put); else await put;
  }
  return resp;
}

function health(request, env) {
  const pub = isPublicMode(env);
  return json({
    ok: true, name: "sitepassport-server", version: VERSION,
    mode: pub ? "public" : "private", auth: !pub, authorized: isAuthorized(request, env),
    ports: allowedPorts(env), geo: geoProvider(env),
  });
}

async function route(request, env, ctx, url) {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (path === "/") {
    return new Response(`SitePassport server ${VERSION} — see /v1/health\n`, { headers: { "content-type": "text/plain; charset=utf-8", ...CORS } });
  }
  if (path === "/v1/health") return health(request, env);
  const known = ["/v1/quick", "/v1/audit", "/v1/badge.svg"];
  if (!known.includes(path)) return error("not_found", "unknown path");
  if (!isAuthorized(request, env)) return error("unauthorized", "missing or invalid bearer token");

  const q = url.searchParams;
  const t = validateTarget(q.get("host"), q.get("port"), env);
  if (t.error) return error(t.error.code, t.error.message);
  const fresh = q.get("fresh") === "1";
  const browserIp = validateBrowserIp(q.get("ip"), env);

  if (path === "/v1/quick") {
    const key = `/v1/quick/${t.host}:${t.port}:${browserIp || ""}`;
    return cachedJson(ctx, key, 1800, fresh, async () => {
      await checkRate(env.RL_QUICK, request);
      return quickCheck(t.host, t.port, browserIp, { env });
    });
  }
  if (path === "/v1/audit") {
    const lang = LANGS.has(q.get("lang")) ? q.get("lang") : "en";
    const key = `/v1/audit/${t.host}:${t.port}:${browserIp || ""}:${lang}`;
    return cachedJson(ctx, key, 600, fresh, async () => {
      await checkRate(env.RL_AUDIT, request);
      return fullAudit(t.host, t.port, browserIp, { env, lang, fresh });
    });
  }
  // /v1/badge.svg: the grade is memoized for 12 h; the rate limit is only charged when an audit runs.
  let grade = null;
  try {
    const r = await memo(`badge/${t.host}:${t.port}`, 43200, async () => {
      await checkRate(env.RL_AUDIT, request);
      const rep = await fullAudit(t.host, t.port, null, { env });
      return { grade: rep.grade };
    }, { fresh });
    grade = r && r.grade;
  } catch (e) {
    if (e instanceof RateLimited) throw e;
    grade = null;
  }
  return new Response(renderBadge(grade), {
    headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": grade ? "public, max-age=43200" : "no-cache", ...CORS },
  });
}

export default {
  async fetch(request, env, ctx) {
    env = env || {};
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "GET" && request.method !== "HEAD") return error("not_found", "unknown path");
    try {
      return await route(request, env, ctx, new URL(request.url));
    } catch (e) {
      if (e instanceof RateLimited) return error("rate_limited", "too many requests, try again later", { "retry-after": "60" });
      return error("internal", "internal error: " + String((e && e.message) || e));
    }
  },
};
