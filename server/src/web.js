// HTTP checks: redirect chain, security headers, cookies, HTTP->HTTPS redirect, security.txt, HSTS preload.
import { errMsg } from "./lib/bytes.js";
import { UA } from "./version.js";
import { baseDomain } from "./domain.js";
import { isIP } from "./net.js";
import { CDN_HEADER_KEYS, detectCdn } from "./providers.js";

async function fetchManual(url, timeoutMs = 8000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { redirect: "manual", headers: { "user-agent": UA, accept: "text/html,*/*" }, signal: ac.signal });
    try { await r.body?.cancel(); } catch {}
    return r;
  } finally { clearTimeout(timer); }
}
function getSetCookies(h) {
  if (typeof h.getSetCookie === "function") return h.getSetCookie();
  const v = h.get("set-cookie");
  return v ? v.split(/,(?=\s*[^;,=\s]+=)/) : [];
}

const PICK = ["strict-transport-security", "content-security-policy", "content-security-policy-report-only", "x-content-type-options",
  "x-frame-options", "referrer-policy", "permissions-policy", "cross-origin-opener-policy", "cross-origin-embedder-policy",
  "cross-origin-resource-policy", "server", "x-powered-by", "x-aspnet-version", "access-control-allow-origin", "access-control-allow-credentials",
  "alt-svc"];

// Same site = same registrable domain (www.example.com and example.com). IP literals compare as-is.
export const siteOf = (h) => (isIP(h) ? h : baseDomain(h.toLowerCase()));
const sameSite = (a, b) => siteOf(a) === siteOf(b);
const resolve = (loc, base) => { try { return new URL(loc, base); } catch { return null; } };

// Parsed Strict-Transport-Security header, or null.
export function parseHsts(v) {
  if (!v) return null;
  const maxAge = Number((v.match(/max-age\s*=\s*"?(\d+)/i) || [])[1] || 0);
  const includeSubDomains = /(^|;)\s*includesubdomains\s*(;|$)/i.test(v);
  const preload = /(^|;)\s*preload\s*(;|$)/i.test(v);
  // hstspreload.org's header requirements: max-age >= 1 year, includeSubDomains and preload.
  return { maxAge, includeSubDomains, preload, preloadReady: maxAge >= 31536000 && includeSubDomains && preload };
}

// HTTP/3 advertised in an Alt-Svc header value (h3, or a draft version such as h3-29).
export const altSvcH3 = (v) => /(^|[\s,])h3(-\d+)?\s*=/i.test(v || "");

// Returns the `http` section of the audit report.
// The HTTPS chain follows redirects that stay on HTTPS within the same site (example.com -> www.example.com);
// a redirect to another site or to plain HTTP is recorded in `leaves` but not fetched.
export async function httpAudit(host, port) {
  const base = `https://${host}${port === 443 ? "" : ":" + port}/`;
  const out = {
    finalStatus: null, chain: [], headers: {}, cookies: [], httpRedirect: null, cdn: null, error: null, tlsFetchFailed: false, certAcceptedByCloudflare: null,
    finalUrl: null, leaves: null, hsts: null, http3: false,
  };
  try {
    let url = base;
    let first = null, final = null;
    for (let i = 0; i < 6; i++) {
      const r = await fetchManual(url);
      out.chain.push({ url, status: r.status, location: r.headers.get("location") || null });
      if (!first) first = r;
      final = r;
      out.finalUrl = url;
      const loc = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && loc) {
        const next = resolve(loc, url);
        if (!next) break;
        if (next.protocol === "https:" && sameSite(next.hostname, host)) {
          if (next.href === url) break;
          url = next.href; continue;
        }
        out.leaves = { url: next.href.slice(0, 300), host: next.hostname, https: next.protocol === "https:", crossSite: !sameSite(next.hostname, host) };
      }
      break;
    }
    out.certAcceptedByCloudflare = true;
    for (const k of PICK) { const v = final.headers.get(k); if (v !== null) out.headers[k] = v; }
    const cdnHeaders = {};
    for (const k of CDN_HEADER_KEYS) { const v = final.headers.get(k) ?? (first ? first.headers.get(k) : null); if (v !== null && v !== undefined) cdnHeaders[k] = v; }
    out.cdn = detectCdn(cdnHeaders);
    const firstHsts = first && first.headers.get("strict-transport-security");
    if (firstHsts && !out.headers["strict-transport-security"]) out.headers["strict-transport-security"] = firstHsts;
    const firstAltSvc = first && first.headers.get("alt-svc");
    if (firstAltSvc && !out.headers["alt-svc"]) out.headers["alt-svc"] = firstAltSvc;
    // HSTS as sent by the audited host itself (the first response), which is what browsers record for it.
    out.hsts = parseHsts(firstHsts || out.headers["strict-transport-security"]);
    out.http3 = altSvcH3(out.headers["alt-svc"]);
    out.finalStatus = final.status;
    out.cookies = [...(first ? getSetCookies(first.headers) : []), ...(final !== first ? getSetCookies(final.headers) : [])].map((c) => {
      const name = c.split("=")[0].trim();
      const lc = c.toLowerCase();
      const ss = (lc.match(/;\s*samesite=(\w+)/) || [])[1] || null;
      return { name, secure: /;\s*secure\b/.test(lc), httpOnly: /;\s*httponly\b/.test(lc), sameSite: ss };
    });
  } catch (e) {
    out.error = errMsg(e);
    if (/certificate|UnknownIssuer|CaUsedAsEndEntity|NotValidForName|Expired|526/i.test(out.error)) out.certAcceptedByCloudflare = false;
    else if (/handshake|tls|ssl|525/i.test(out.error)) out.tlsFetchFailed = true;
  }
  if (port === 443) out.httpRedirect = await httpRedirect(host);
  return out;
}

// Follows http://host/ while it stays on plain HTTP within the same site (at most 4 requests) and stops at the
// first hop to HTTPS, which is not fetched (the HTTPS side is audited separately).
// { status, location, toHttps, hops: [{ url, status, location }], finalUrl, crossSite } or { error }.
export async function httpRedirect(host) {
  let url = `http://${host}/`;
  const hops = [];
  try {
    for (let i = 0; i < 4; i++) {
      const r = await fetchManual(url);
      const loc = r.headers.get("location");
      hops.push({ url, status: r.status, location: loc || null });
      if (!(r.status >= 300 && r.status < 400 && loc)) break;
      const next = resolve(loc, url);
      if (!next) break;
      url = next.href;
      if (next.protocol !== "http:" || !sameSite(next.hostname, host) || i === 3) break;
    }
  } catch (e) {
    if (!hops.length) return { error: errMsg(e) };
  }
  const end = resolve(url, `http://${host}/`);
  return {
    status: hops[0].status, location: hops[0].location,
    toHttps: !!end && end.protocol === "https:",
    hops, finalUrl: url.slice(0, 300), crossSite: !!end && !sameSite(end.hostname, host),
  };
}

export async function securityTxt(host, port) {
  const none = { present: false, contact: null, expires: null, expired: null };
  try {
    const r = await fetch(`https://${host}${port === 443 ? "" : ":" + port}/.well-known/security.txt`, { headers: { "user-agent": UA } });
    if (!r.ok || !/text\/plain/i.test(r.headers.get("content-type") || "")) { try { await r.body?.cancel(); } catch {} return none; }
    const t = (await r.text()).slice(0, 8192);
    const exp = (t.match(/^Expires:\s*(.+)$/mi) || [])[1];
    return { present: /^Contact:/mi.test(t), contact: (t.match(/^Contact:\s*(.+)$/mi) || [])[1] || null, expires: exp || null, expired: exp ? new Date(exp) < new Date() : null };
  } catch { return none; }
}

export async function hstsPreload(host) {
  const names = [host];
  const bd = baseDomain(host);
  if (bd !== host) names.push(bd);
  const out = {};
  await Promise.all(names.map(async (n) => {
    try {
      const r = await fetch(`https://hstspreload.org/api/v2/status?domain=${encodeURIComponent(n)}`, { headers: { "user-agent": UA } });
      const j = await r.json();
      out[n] = j.status || "unknown";
    } catch { out[n] = "unknown"; }
  }));
  return out;
}
