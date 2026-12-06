// HTTP checks: redirect chain, security headers, cookies, HTTP->HTTPS redirect, security.txt, HSTS preload.
import { errMsg } from "./lib/bytes.js";
import { UA } from "./version.js";
import { baseDomain } from "./domain.js";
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
  "cross-origin-resource-policy", "server", "x-powered-by", "x-aspnet-version", "access-control-allow-origin", "access-control-allow-credentials"];

// Returns the `http` section of the audit report.
export async function httpAudit(host, port) {
  const base = `https://${host}${port === 443 ? "" : ":" + port}/`;
  const out = { finalStatus: null, chain: [], headers: {}, cookies: [], httpRedirect: null, cdn: null, error: null, tlsFetchFailed: false, certAcceptedByCloudflare: null };
  try {
    let url = base;
    let first = null, final = null;
    for (let i = 0; i < 6; i++) {
      const r = await fetchManual(url);
      out.chain.push({ url, status: r.status, location: r.headers.get("location") || null });
      if (!first) first = r;
      const loc = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && loc) {
        const next = new URL(loc, url);
        if (next.hostname !== host || next.protocol !== "https:") { final = r; break; }
        url = next.href; final = r; continue;
      }
      final = r; break;
    }
    out.certAcceptedByCloudflare = true;
    for (const k of PICK) { const v = final.headers.get(k); if (v !== null) out.headers[k] = v; }
    const cdnHeaders = {};
    for (const k of CDN_HEADER_KEYS) { const v = final.headers.get(k) ?? (first ? first.headers.get(k) : null); if (v !== null && v !== undefined) cdnHeaders[k] = v; }
    out.cdn = detectCdn(cdnHeaders);
    const firstHsts = first && first.headers.get("strict-transport-security");
    if (firstHsts && !out.headers["strict-transport-security"]) out.headers["strict-transport-security"] = firstHsts;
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
  if (port === 443) {
    try {
      const r = await fetchManual(`http://${host}/`);
      const loc = r.headers.get("location");
      out.httpRedirect = { status: r.status, location: loc || null, toHttps: !!(loc && /^https:\/\//i.test(new URL(loc, `http://${host}/`).href)) };
    } catch (e) {
      out.httpRedirect = { error: errMsg(e) };
    }
  }
  return out;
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
