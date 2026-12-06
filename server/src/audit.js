// Orchestration for /v1/quick and /v1/audit.
import { errMsg } from "./lib/bytes.js";
import { VERSION } from "./version.js";
import { fullTLS, quickTLS } from "./tls/scan.js";
import { parseCert, hostMatches } from "./x509.js";
import { dnsAudit, emailAudit, resolveHost } from "./dns.js";
import { httpAudit, hstsPreload, securityTxt } from "./web.js";
import { ipInfo, isIP } from "./net.js";
import { baseDomain, domainAudit, domainQuick, platformDomain, platformSuffix } from "./domain.js";
import { whoisDomain } from "./whois.js";
import { findingsFor } from "./findings.js";
import { hostSignals } from "./hostname.js";

function tlsStatus(ok, blocked, behindCloudflare) {
  if (ok) return "ok";
  if (blocked) return behindCloudflare ? "cloudflare" : "blocked";
  return "failed";
}

// ───────────── /v1/quick ─────────────
export async function quickCheck(host, port, browserIp, { env = {} } = {}) {
  const ipHost = isIP(host);
  const bd = ipHost ? null : baseDomain(host);
  const platform = ipHost ? null : platformSuffix(host);

  const tlsP = quickTLS(host, port).catch((e) => ({ ok: false, blocked: false, error: errMsg(e), alert: null }));
  const dnsP = ipHost ? Promise.resolve({ a: [host], aaaa: [], behindCloudflare: false }) : resolveHost(host).catch(() => null);
  const serverP = dnsP.then(async (d) => {
    const resolved = d ? [...d.a, ...d.aaaa] : [];
    const ip = browserIp || resolved[0];
    if (!ip) return null;
    const info = await ipInfo(ip, { env, lang: "en", withPtr: false }).catch(() => null);
    const g = (info && info.geo) || {};
    return {
      ip, source: browserIp ? "browser" : "dns",
      asn: info ? info.asn : null, asName: info ? info.asName : null, provider: info ? info.provider : null, kind: info ? info.kind : null,
      countryCode: g.countryCode || (info && info.registryCountry) || null, country: g.country || null, region: g.region || null, city: g.city || null,
    };
  });
  const domainP = !bd ? Promise.resolve(null) : platform ? Promise.resolve(platformDomain(bd, platform)) : domainQuick(bd).catch(() => null);

  const [t, dns, server, domain] = await Promise.all([tlsP, dnsP, serverP, domainP]);
  const status = tlsStatus(t.ok, t.blocked, !!(dns && dns.behindCloudflare));
  const tls = status === "ok"
    ? { status, version: t.version, cipher: t.cipher, keyExchange: t.keyExchange, group: t.group, postQuantum: !!t.postQuantum, error: null, alert: null }
    : { status, version: null, cipher: null, keyExchange: null, group: null, postQuantum: false, error: status === "failed" ? (t.error || null) : null, alert: t.alert || null };
  return { host, port, version: VERSION, generatedAt: new Date().toISOString(), tls, server, domain, hostSignals: hostSignals(host) };
}

// ───────────── /v1/audit ─────────────
async function serverAudit(dns, browserIp, cdn, env, lang) {
  const resolved = dns ? [...(dns.a || []), ...(dns.aaaa || [])] : [];
  const primary = resolved[0] || null;
  const out = { resolvedIps: resolved, browserIp: browserIp || null, resolved: null, browser: null, sameNetwork: null, cdn: cdn || null };
  const tasks = [];
  if (primary) tasks.push(ipInfo(primary, { env, lang }).then((x) => { out.resolved = x; }).catch(() => {}));
  if (browserIp && browserIp !== primary) tasks.push(ipInfo(browserIp, { env, lang }).then((x) => { out.browser = x; }).catch(() => {}));
  await Promise.all(tasks);
  if (browserIp && browserIp === primary) out.browser = out.resolved;
  if (out.browser && out.resolved) out.sameNetwork = resolved.includes(browserIp) || !!(out.browser.asn && out.browser.asn === out.resolved.asn);
  if (!out.cdn) { const k = out.browser || out.resolved || {}; if (k.kind === "cdn") out.cdn = k.provider; }
  return out;
}

const pickCert = (c, host, now) => ({
  subject: c.subject, issuer: c.issuer, serial: c.serial, notBefore: c.notBefore, notAfter: c.notAfter,
  daysLeft: c.notAfter ? Math.floor((new Date(c.notAfter) - now) / 86400000) : null,
  issuedDaysAgo: c.notBefore ? Math.floor((now - new Date(c.notBefore)) / 86400000) : null,
  lifetimeDays: c.notBefore && c.notAfter ? Math.round((new Date(c.notAfter) - new Date(c.notBefore)) / 86400000) : null,
  sanCount: c.san.length, wildcard: c.san.some((n) => n.startsWith("*.")),
  key: c.key, signatureAlgorithm: c.signatureAlgorithm, san: c.san, ipSan: c.ipSan, sctEmbedded: c.sctEmbedded, mustStaple: c.mustStaple,
  validation: c.validation, selfIssued: c.selfIssued, hostnameMatches: hostMatches(host, c),
  sha256: c.sha256, spkiSha256: c.spkiSha256, ocspUrl: c.ocspUrl,
});
const pickChain = (c) => (c.error ? c : { subject: c.subject, issuer: c.issuer, notAfter: c.notAfter, key: c.key, signatureAlgorithm: c.signatureAlgorithm, isCA: c.isCA });

function buildTls(raw, dns) {
  const t = raw || { reachable: false, error: "unknown error" };
  const status = t.reachable
    ? (t.handshake ? "ok" : "failed")
    : tlsStatus(false, t.blocked, !!(dns && dns.behindCloudflare));
  if (status !== "ok") {
    return {
      status, negotiated: null, versions: null, tls12: null, acceptsRsaKeyExchange: null, accepts3DES: null, acceptsRC4: null,
      postQuantum: null, ocspStapled: null, sctViaTls: 0,
      error: status === "failed" ? (t.negotiatedError || t.error || null) : null,
    };
  }
  return {
    status, negotiated: t.negotiated, versions: t.versions, tls12: t.tls12,
    acceptsRsaKeyExchange: t.acceptsRsaKeyExchange, accepts3DES: t.accepts3DES, acceptsRC4: t.acceptsRC4,
    postQuantum: t.postQuantum, ocspStapled: t.ocspStapled, sctViaTls: t.sctViaTls, error: t.negotiatedError || null,
  };
}

export async function fullAudit(host, port, browserIp, { env = {}, lang = "en", fresh = false } = {}) {
  const started = Date.now();
  const ipHost = isIP(host);
  const bd = ipHost ? host : baseDomain(host);
  const platform = ipHost ? null : platformSuffix(host);
  const fail = (e) => ({ error: errMsg(e) });

  const tlsP = fullTLS(host, port).catch((e) => ({ tls: { reachable: false, error: errMsg(e) }, certs: [] }));
  const httpP = httpAudit(host, port).catch((e) => ({ finalStatus: null, chain: [], headers: {}, cookies: [], httpRedirect: null, cdn: null, error: errMsg(e), tlsFetchFailed: false, certAcceptedByCloudflare: null, finalUrl: null, leaves: null, hsts: null, http3: false }));
  const dnsP = ipHost ? Promise.resolve(null) : dnsAudit(host).catch(fail);
  const serverP = Promise.all([dnsP, httpP])
    .then(([d, h]) => serverAudit(d && !d.error ? d : (ipHost ? { a: [host], aaaa: [] } : null), browserIp, h && h.cdn, env, lang))
    .catch(fail);
  const domainP = ipHost ? Promise.resolve(null)
    : platform ? Promise.resolve(platformDomain(bd, platform))
    : domainAudit(bd, { whois: whoisDomain, fresh }).catch(() => ({ domain: bd, error: "unavailable" }));

  const [tlsRes, http, dnsRes, email, sectxt, preload, server, domain] = await Promise.all([
    tlsP, httpP, dnsP,
    ipHost ? null : emailAudit(bd).catch(fail),
    securityTxt(host, port),
    ipHost ? null : hstsPreload(host),
    serverP, domainP,
  ]);
  const dns = dnsRes && !dnsRes.error ? dnsRes : null;
  const tls = buildTls(tlsRes.tls, dns);

  const now = Date.now();
  const parsed = [];
  for (const c of tlsRes.certs || []) {
    try { parsed.push(await parseCert(c)); } catch (e) { parsed.push({ error: "unparseable certificate: " + errMsg(e) }); }
  }
  const certificate = parsed[0] && !parsed[0].error ? pickCert(parsed[0], host, now) : null;
  // HTTP/3 can be advertised by Alt-Svc (seen by httpAudit) or by the DNS HTTPS record.
  if (http && dns && dns.https && (dns.https.alpn || []).includes("h3")) http.http3 = true;

  const report = {
    host, port, registrableDomain: ipHost ? null : bd, hostSignals: hostSignals(host), version: VERSION, generatedAt: new Date(now).toISOString(), durationMs: 0,
    score: 0, grade: "F", summary: null, findings: [],
    tls, certificate, chain: parsed.map(pickChain), http,
    dns, dnsError: dnsRes && dnsRes.error ? dnsRes.error : null,
    email: email && !email.error ? email : null,
    securityTxt: sectxt, hstsPreload: preload,
    server: server && !server.error ? server : null,
    domain,
    links: {
      ssllabs: `https://www.ssllabs.com/ssltest/analyze.html?d=${encodeURIComponent(host)}`,
      observatory: `https://developer.mozilla.org/en-US/observatory/analyze?host=${encodeURIComponent(host)}`,
      crtsh: `https://crt.sh/?q=${encodeURIComponent(host)}`,
      hstspreload: `https://hstspreload.org/?domain=${encodeURIComponent(bd)}`,
      internetnl: `https://internet.nl/site/${encodeURIComponent(host)}/`,
    },
  };
  Object.assign(report, findingsFor(report, now));
  report.durationMs = Date.now() - started;
  return report;
}
