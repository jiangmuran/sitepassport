// Pluggable IP geolocation. GEO_PROVIDER = "ip-api" (default) | "ipinfo" (needs IPINFO_TOKEN) | "none".
// Each lookup returns { geo, asn } where geo is
// { countryCode, country, region, city, isp, org, hosting, mobile, proxy, source } or null.

import { UA } from "./version.js";

const IP_API_LANGS = new Set(["en", "de", "es", "pt-BR", "fr", "ja", "zh-CN", "ru"]);

export function geoProvider(env = {}) {
  const p = String(env.GEO_PROVIDER || "ip-api").trim().toLowerCase();
  if (p === "none") return "none";
  if (p === "ipinfo") return env.IPINFO_TOKEN ? "ipinfo" : "none"; // ipinfo lite requires a token
  return "ip-api";
}

async function fetchJson(url, timeoutMs = 5000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { accept: "application/json", "user-agent": UA } });
    if (!r.ok) { try { await r.body?.cancel(); } catch {} return null; }
    return await r.json();
  } catch { return null; } finally { clearTimeout(timer); }
}

// ip-api.com free tier is HTTP only; this request goes from the Worker to ip-api, not through the user's network.
async function ipApi(ip, lang) {
  const l = IP_API_LANGS.has(lang) ? lang : "en";
  const j = await fetchJson(`http://ip-api.com/json/${encodeURIComponent(ip)}?lang=${l}&fields=status,message,country,countryCode,regionName,city,isp,org,as,hosting,proxy,mobile`);
  if (!j || j.status !== "success") return { geo: null, asn: null };
  return {
    geo: { countryCode: j.countryCode || null, country: j.country || null, region: j.regionName || null, city: j.city || null, isp: j.isp || null, org: j.org || null, hosting: !!j.hosting, mobile: !!j.mobile, proxy: !!j.proxy, source: "ip-api.com" },
    asn: j.as ? Number((j.as.match(/^AS(\d+)/) || [])[1]) || null : null,
  };
}

// ipinfo.io Lite: country and ASN only (no region/city/flags).
async function ipinfoLite(ip, token) {
  const j = await fetchJson(`https://api.ipinfo.io/lite/${encodeURIComponent(ip)}?token=${encodeURIComponent(token)}`);
  if (!j || j.error) return { geo: null, asn: null };
  const name = j.as_name || null;
  return {
    geo: { countryCode: j.country_code || null, country: j.country || null, region: j.region || null, city: j.city || null, isp: name, org: name, hosting: null, mobile: null, proxy: null, source: "ipinfo.io" },
    asn: j.asn ? Number(String(j.asn).replace(/^AS/i, "")) || null : null,
  };
}

export async function lookupGeo(ip, env = {}, lang = "en") {
  const p = geoProvider(env);
  if (p === "none") return { geo: null, asn: null };
  if (p === "ipinfo") return ipinfoLite(ip, env.IPINFO_TOKEN);
  return ipApi(ip, lang);
}
