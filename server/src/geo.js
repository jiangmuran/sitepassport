// IP geolocation, aggregated across several free sources with fallback.
//
// GEO_PROVIDER = "auto" (default) | "none" | a comma list such as "ip-api,geojs,ripe".
//   auto = ip-api → geojs → ipinfo (only with IPINFO_TOKEN) → ripe
//   ipwhois is available but not in auto: it does not answer requests from Cloudflare's network.
// Each source has a short timeout. A source that answers 429/403 (or reports its quota is used up)
// is skipped until its window resets, so one rate-limited source never blanks the location.
//
// Each lookup returns { geo, asn } where geo is
// { countryCode, country, region, city, isp, org, hosting, mobile, proxy, source } or null.

import { UA } from "./version.js";

const IP_API_LANGS = new Set(["en", "de", "es", "pt-BR", "fr", "ja", "zh-CN", "ru"]);
const TIMEOUT_MS = 2500;
const NONE = { geo: null, asn: null };

// Isolate-local cool-downs: provider name → epoch ms until which it is skipped.
const cooldown = new Map();
export function _resetCooldowns() { cooldown.clear(); }
const cooling = (name, now = Date.now()) => (cooldown.get(name) || 0) > now;
function coolFor(name, seconds) {
  const s = Math.min(Math.max(Number(seconds) || 60, 5), 3600);
  cooldown.set(name, Date.now() + s * 1000);
}

const asnNum = (v) => { const m = String(v == null ? "" : v).match(/^(?:AS)?(\d+)/i); return m ? Number(m[1]) || null : null; };
const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
const cc = (v) => { const s = str(v); return s && /^[A-Za-z]{2}$/.test(s) ? s.toUpperCase() : null; };

async function getJson(name, url, timeoutMs = TIMEOUT_MS) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ac.signal, redirect: "follow", headers: { accept: "application/json", "user-agent": UA } });
    if (r.status === 429 || r.status === 403) {
      coolFor(name, r.headers.get("retry-after") || r.headers.get("x-ttl") || 60);
      try { await r.body?.cancel(); } catch {}
      return null;
    }
    // ip-api: X-Rl = requests left in the window, X-Ttl = seconds until it resets.
    if (r.headers.get("x-rl") === "0") coolFor(name, r.headers.get("x-ttl"));
    if (!r.ok) { try { await r.body?.cancel(); } catch {} return null; }
    return await r.json();
  } catch { return null; } finally { clearTimeout(timer); }
}

// Each source: (ip, ctx) → { geo, asn } | null. Parsers are exported for tests.
export const parse = {
  // ip-api.com free tier: HTTP only (Worker → ip-api, never via the user's network). Localized names,
  // plus hosting / mobile / proxy flags that no other free source offers.
  "ip-api": (j) => j && j.status === "success" ? {
    geo: { countryCode: cc(j.countryCode), country: str(j.country), region: str(j.regionName), city: str(j.city), isp: str(j.isp), org: str(j.org), hosting: !!j.hosting, mobile: !!j.mobile, proxy: !!j.proxy, source: "ip-api.com" },
    asn: asnNum(j.as),
  } : null,
  geojs: (j) => j && cc(j.country_code) ? {
    geo: { countryCode: cc(j.country_code), country: str(j.country), region: str(j.region), city: str(j.city), isp: str(j.organization_name), org: str(j.organization_name), hosting: null, mobile: null, proxy: null, source: "geojs.io" },
    asn: asnNum(j.asn),
  } : null,
  ipinfo: (j) => j && !j.error && cc(j.country_code) ? {
    geo: { countryCode: cc(j.country_code), country: str(j.country), region: null, city: null, isp: str(j.as_name), org: str(j.as_name), hosting: null, mobile: null, proxy: null, source: "ipinfo.io" },
    asn: asnNum(j.asn),
  } : null,
  // RIPEstat serves MaxMind GeoLite data: country + city only.
  ripe: (j) => {
    const loc = j && j.status === "ok" && j.data && j.data.located_resources && j.data.located_resources[0];
    const l = loc && loc.locations && loc.locations[0];
    return l && cc(l.country) ? {
      geo: { countryCode: cc(l.country), country: null, region: null, city: str(l.city), isp: null, org: null, hosting: null, mobile: null, proxy: null, source: "stat.ripe.net" },
      asn: null,
    } : null;
  },
  ipwhois: (j) => j && j.success && cc(j.country_code) ? {
    geo: { countryCode: cc(j.country_code), country: str(j.country), region: str(j.region), city: str(j.city), isp: str(j.connection && j.connection.isp), org: str(j.connection && j.connection.org), hosting: null, mobile: null, proxy: null, source: "ipwho.is" },
    asn: asnNum(j.connection && j.connection.asn),
  } : null,
};

const url = {
  "ip-api": (ip, { lang }) => `http://ip-api.com/json/${encodeURIComponent(ip)}?lang=${IP_API_LANGS.has(lang) ? lang : "en"}&fields=status,message,country,countryCode,regionName,city,isp,org,as,hosting,proxy,mobile`,
  geojs: (ip) => `https://get.geojs.io/v1/ip/geo/${encodeURIComponent(ip)}.json`,
  ipinfo: (ip, { env }) => `https://api.ipinfo.io/lite/${encodeURIComponent(ip)}?token=${encodeURIComponent(env.IPINFO_TOKEN)}`,
  ripe: (ip) => `https://stat.ripe.net/data/maxmind-geo-lite/data.json?resource=${encodeURIComponent(ip)}&sourceapp=sitepassport`,
  ipwhois: (ip) => `https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country,country_code,region,city,connection`,
};

const AUTO = ["ip-api", "geojs", "ipinfo", "ripe"];
const ALIASES = { "ip-api.com": "ip-api", ipapi: "ip-api", "geojs.io": "geojs", ripestat: "ripe", "ipwho.is": "ipwhois", "ipinfo.io": "ipinfo" };

// The ordered list of sources this deployment will try.
export function geoChain(env = {}) {
  const raw = String(env.GEO_PROVIDER || "auto").trim().toLowerCase();
  if (raw === "none") return [];
  const list = raw === "auto" ? AUTO : raw.split(",").map((s) => ALIASES[s.trim()] || s.trim()).filter((s) => url[s]);
  const out = [...new Set(list)].filter((s) => s !== "ipinfo" || env.IPINFO_TOKEN); // ipinfo Lite needs a token
  return out;
}

// A short label for /v1/health and cache keys.
export function geoProvider(env = {}) {
  const c = geoChain(env);
  return c.length ? c.join("+") : "none";
}

export async function lookupGeo(ip, env = {}, lang = "en") {
  for (const name of geoChain(env)) {
    if (cooling(name)) continue;
    const r = parse[name](await getJson(name, url[name](ip, { env, lang })));
    if (r && r.geo) return r;
  }
  return NONE;
}
