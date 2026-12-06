// Findings and scoring. Pure: takes an audit report, returns { findings, score, grade, summary }.
// Findings are language-neutral { id, severity, category, params }; the extension translates ids.

export const WEIGHT = { critical: 40, high: 20, medium: 10, low: 3, info: 0, pass: 0 };
export const SEVERITIES = ["critical", "high", "medium", "low", "info", "pass"];
const ORDER = Object.fromEntries(SEVERITIES.map((s, i) => [s, i]));

export function gradeFor(score, hasCritical) {
  if (hasCritical) return "F";
  return score >= 95 ? "A+" : score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : score >= 40 ? "D" : "F";
}

const isNum = (x) => typeof x === "number" && Number.isFinite(x);

export function findingsFor(report, now = Date.now()) {
  const F = [];
  const add = (severity, category, id, params = {}) => F.push({ id, severity, category, params });
  const { tls, certificate: cert, http, dns, email } = report;

  if (tls && tls.status === "ok") {
    const v = tls.versions || {};
    if (v["TLS 1.3"]) add("pass", "tls", "tls.v13.supported");
    else add("medium", "tls", "tls.v13.missing", { negotiated: tls.negotiated ? tls.negotiated.version : null });
    if (v["TLS 1.0"]) add("medium", "tls", "tls.v10.enabled");
    if (v["TLS 1.1"]) add("medium", "tls", "tls.v11.enabled");
    if (!v["TLS 1.0"] && !v["TLS 1.1"]) add("pass", "tls", "tls.legacy.disabled");
    if (tls.negotiated && tls.negotiated.keyExchange === "RSA") add("high", "tls", "tls.negotiated.rsa", { cipher: tls.negotiated.cipher });
    if (tls.acceptsRsaKeyExchange) add("low", "tls", "tls.rsa_kx.accepted", { cipher: tls.acceptsRsaKeyExchange });
    if (tls.accepts3DES) add("medium", "tls", "tls.3des.accepted", { cipher: tls.accepts3DES });
    if (tls.acceptsRC4) add("high", "tls", "tls.rc4.accepted", { cipher: tls.acceptsRC4 });
    if (tls.tls12 && tls.tls12.dhBits && tls.tls12.dhBits < 2048) add("medium", "tls", "tls.dh.weak", { bits: tls.tls12.dhBits });
    if (tls.tls12 && tls.tls12.secureRenegotiation === false) add("low", "tls", "tls.renegotiation.insecure");
    if (tls.postQuantum) add("pass", "tls", "tls.pq.supported", { group: tls.postQuantum });
    else if (v["TLS 1.3"]) add("info", "tls", "tls.pq.missing");
    if (!tls.ocspStapled) add("info", "tls", "tls.ocsp.missing");
  } else if (tls && tls.status === "cloudflare") {
    add("pass", "tls", "tls.cloudflare.assumed");
  } else if (tls && tls.status === "blocked") {
    add("info", "tls", "tls.blocked");
  } else if (tls) {
    add("high", "tls", "tls.unreachable", { error: tls.error || null });
  }

  if (cert) {
    const days = Math.floor((new Date(cert.notAfter) - now) / 86400000);
    if (days < 0) add("critical", "cert", "cert.expired", { notAfter: cert.notAfter });
    else if (days < 14) add("high", "cert", "cert.expiring", { days });
    else if (days < 30) add("medium", "cert", "cert.expiring", { days });
    else add("pass", "cert", "cert.valid", { days });
    if (!cert.hostnameMatches) add("critical", "cert", "cert.name_mismatch", { names: (cert.san || []).slice(0, 8) });
    if (cert.selfIssued) add("critical", "cert", "cert.self_signed");
    if (/sha1|md5/i.test(cert.signatureAlgorithm || "")) add("high", "cert", "cert.weak_signature", { algorithm: cert.signatureAlgorithm });
    if (cert.key && cert.key.type === "RSA" && cert.key.bits < 2048) add("high", "cert", "cert.weak_key", { bits: cert.key.bits });
    if ((cert.sctEmbedded || 0) + ((tls && tls.sctViaTls) || 0) === 0) add("medium", "cert", "cert.no_sct");
  }
  if (http && http.certAcceptedByCloudflare === false) add("critical", "cert", "cert.untrusted", { error: http.error || null });
  if (http && http.tlsFetchFailed) add("medium", "tls", "tls.fetch_failed", { error: http.error || null });

  if (http && !http.error) {
    const h = http.headers || {};
    const hsts = h["strict-transport-security"];
    if (!hsts) add("medium", "headers", "headers.hsts.missing");
    else {
      const ma = Number((hsts.match(/max-age=(\d+)/i) || [])[1] || 0);
      if (ma < 15768000) add("low", "headers", "headers.hsts.short", { maxAge: ma });
      else add("pass", "headers", "headers.hsts.ok", { includeSubDomains: /includesubdomains/i.test(hsts), preload: /preload/i.test(hsts) });
    }
    const csp = h["content-security-policy"];
    if (!csp) add("medium", "headers", "headers.csp.missing", { reportOnly: !!h["content-security-policy-report-only"] });
    else {
      const scriptSrc = (csp.match(/(?:^|;)\s*script-src\s+([^;]+)/i) || csp.match(/(?:^|;)\s*default-src\s+([^;]+)/i) || [])[1] || "";
      if (/'unsafe-inline'/.test(scriptSrc) && !/'nonce-|'sha(256|384|512)-|'strict-dynamic'/.test(scriptSrc)) add("low", "headers", "headers.csp.unsafe_inline");
      if (/'unsafe-eval'/.test(scriptSrc)) add("low", "headers", "headers.csp.unsafe_eval");
      if (!/'unsafe-inline'|'unsafe-eval'/.test(scriptSrc)) add("pass", "headers", "headers.csp.ok");
    }
    if (!/nosniff/i.test(h["x-content-type-options"] || "")) add("low", "headers", "headers.nosniff.missing");
    if (!h["x-frame-options"] && !/frame-ancestors/i.test(csp || "")) add("low", "headers", "headers.clickjacking.missing");
    if (!h["referrer-policy"]) add("info", "headers", "headers.referrer.missing");
    if (/unsafe-url/i.test(h["referrer-policy"] || "")) add("low", "headers", "headers.referrer.unsafe_url");
    for (const k of ["server", "x-powered-by", "x-aspnet-version"]) if (h[k] && /\d/.test(h[k])) add("low", "headers", "headers.version_leak", { header: k, value: h[k] });
    if (h["access-control-allow-origin"] === "*" && /true/i.test(h["access-control-allow-credentials"] || "")) add("medium", "headers", "headers.cors.wildcard_credentials");
    for (const c of http.cookies || []) {
      if (!c.secure) add("medium", "cookies", "cookie.insecure", { name: c.name });
      if (!c.sameSite) add("info", "cookies", "cookie.no_samesite", { name: c.name });
    }
    if (http.httpRedirect) {
      if (http.httpRedirect.toHttps) add("pass", "http", "http.redirect.ok");
      else if (http.httpRedirect.status && http.httpRedirect.status < 400) add("high", "http", "http.redirect.missing", { status: http.httpRedirect.status });
    }
  } else if (http && http.error && !http.tlsFetchFailed && http.certAcceptedByCloudflare !== false) {
    add("info", "http", "http.unreachable", { error: http.error });
  }

  if (report.hstsPreload) {
    const pre = Object.entries(report.hstsPreload).find(([, s]) => s === "preloaded");
    if (pre) add("pass", "http", "http.hsts_preloaded", { domain: pre[0] });
  }
  if (report.securityTxt && !report.securityTxt.present) add("info", "http", "http.security_txt.missing");
  else if (report.securityTxt && report.securityTxt.expired) add("low", "http", "http.security_txt.expired");

  if (dns) {
    if (!dns.caa) add("low", "dns", "dns.caa.missing");
    else {
      const issuers = dns.caa.records.filter((r) => r.tag === "issue" || r.tag === "issuewild");
      add("pass", "dns", "dns.caa.present", { at: dns.caa.at, issuers: issuers.map((r) => r.value) });
      if (!issuers.some((r) => /accounturi=/i.test(r.value || ""))) add("info", "dns", "dns.caa.no_accounturi");
    }
    if (dns.dnssec) add("pass", "dns", "dns.dnssec.ok");
    else add("low", "dns", "dns.dnssec.missing");
    if (dns.https && dns.https.ech) add("pass", "dns", "dns.ech.present");
    if (!(dns.aaaa || []).length) add("info", "dns", "dns.ipv6.missing");
  }

  const dom = report.domain;
  if (dom && !dom.error && !dom.platform) {
    if (isNum(dom.ageDays)) {
      if (dom.ageDays < 30) add("high", "domain", "domain.new", { days: dom.ageDays });
      else if (dom.ageDays < 365) add("low", "domain", "domain.young", { days: dom.ageDays });
    }
    if (isNum(dom.expiresInDays) && dom.expiresInDays < 30) add("medium", "domain", "domain.expiring", { days: Math.max(dom.expiresInDays, 0) });
  }

  const srv = report.server;
  if (srv && srv.sameNetwork === false && srv.browser && srv.resolved) {
    add("info", "server", "server.network_mismatch", {
      browserIp: srv.browserIp, browserAsn: srv.browser.asn || null, browserNet: srv.browser.provider || srv.browser.asName || null,
      resolvedIp: srv.resolved.ip, resolvedAsn: srv.resolved.asn || null, resolvedNet: srv.resolved.provider || srv.resolved.asName || null,
    });
  }
  if (email) {
    if (!email.spf) add("low", "email", "email.spf.missing", { domain: email.domain });
    else if (/^\+?all$/.test(email.spfAll || "")) add("medium", "email", "email.spf.plus_all");
    if (!email.dmarc) add("low", "email", "email.dmarc.missing", { domain: email.domain });
    else if (email.dmarcPolicy === "none") add("info", "email", "email.dmarc.none");
    else add("pass", "email", "email.dmarc.ok", { policy: email.dmarcPolicy });
  }

  const score = Math.max(0, 100 - F.reduce((s, f) => s + WEIGHT[f.severity], 0));
  const summary = Object.fromEntries(SEVERITIES.map((s) => [s, 0]));
  for (const f of F) summary[f.severity]++;
  const grade = gradeFor(score, summary.critical > 0);
  F.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  return { findings: F, score, grade, summary };
}
