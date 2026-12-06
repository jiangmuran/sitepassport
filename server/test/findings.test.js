import { test } from "node:test";
import assert from "node:assert/strict";
import { findingsFor, gradeFor } from "../src/findings.js";

const NOW = Date.parse("2026-12-06T00:00:00Z");
const DAY = 86400000;
const ids = (r) => r.findings.map((f) => f.id);

// A well-configured site: only pass/info findings.
function goodReport() {
  return {
    tls: {
      status: "ok", negotiated: { version: "TLS 1.3", cipher: "TLS_AES_128_GCM_SHA256", keyExchange: "(EC)DHE" },
      versions: { "TLS 1.3": true, "TLS 1.2": true, "TLS 1.1": false, "TLS 1.0": false },
      tls12: { secureRenegotiation: true, dhBits: null }, acceptsRsaKeyExchange: false, accepts3DES: false, acceptsRC4: false,
      postQuantum: "X25519MLKEM768", ocspStapled: true, sctViaTls: 0,
    },
    certificate: { notAfter: new Date(NOW + 90 * DAY).toISOString(), hostnameMatches: true, selfIssued: false, signatureAlgorithm: "ecdsaWithSHA256", key: { type: "ECDSA", bits: 256 }, san: ["a.com"], sctEmbedded: 2 },
    http: {
      error: null, headers: {
        "strict-transport-security": "max-age=63072000; includeSubDomains; preload",
        "content-security-policy": "default-src 'self'; frame-ancestors 'none'", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
      }, cookies: [{ name: "s", secure: true, sameSite: "Lax" }], httpRedirect: { status: 301, toHttps: true }, certAcceptedByCloudflare: true,
    },
    hstsPreload: { "a.com": "preloaded" },
    securityTxt: { present: true, expired: false },
    dns: { aaaa: ["2001:db8::1"], dnssec: true, caa: { at: "a.com", records: [{ tag: "issue", value: "letsencrypt.org; accounturi=x" }] }, https: { ech: true } },
    domain: { domain: "a.com", ageDays: 5000, expiresInDays: 300 },
    email: { domain: "a.com", spf: "v=spf1 -all", spfAll: "-all", dmarc: "v=DMARC1; p=reject", dmarcPolicy: "reject" },
  };
}

test("good report scores A+ with only pass findings", () => {
  const r = findingsFor(goodReport(), NOW);
  assert.equal(r.score, 100);
  assert.equal(r.grade, "A+");
  assert.equal(r.summary.critical + r.summary.high + r.summary.medium + r.summary.low, 0);
  for (const id of ["tls.v13.supported", "tls.legacy.disabled", "tls.pq.supported", "cert.valid", "headers.hsts.ok", "headers.csp.ok",
    "http.redirect.ok", "http.hsts_preloaded", "dns.caa.present", "dns.dnssec.ok", "dns.ech.present", "email.dmarc.ok"]) {
    assert.ok(ids(r).includes(id), id);
  }
  const hsts = r.findings.find((f) => f.id === "headers.hsts.ok");
  assert.deepEqual(hsts.params, { includeSubDomains: true, preload: true });
  assert.deepEqual(r.findings.find((f) => f.id === "dns.caa.present").params, { at: "a.com", issuers: ["letsencrypt.org; accounturi=x"] });
  for (const f of r.findings) assert.deepEqual(Object.keys(f), ["id", "severity", "category", "params"]);
});

test("expired certificate is critical and forces F", () => {
  const rep = goodReport();
  rep.certificate.notAfter = new Date(NOW - 2 * DAY).toISOString();
  const r = findingsFor(rep, NOW);
  assert.ok(ids(r).includes("cert.expired"));
  assert.equal(r.findings[0].severity, "critical");
  assert.equal(r.score, 60);
  assert.equal(r.grade, "F");
  assert.equal(r.summary.critical, 1);
});

test("expiring thresholds", () => {
  const rep = goodReport();
  rep.certificate.notAfter = new Date(NOW + 10 * DAY + 1000).toISOString();
  let f = findingsFor(rep, NOW).findings.find((x) => x.id === "cert.expiring");
  assert.equal(f.severity, "high"); assert.equal(f.params.days, 10);
  rep.certificate.notAfter = new Date(NOW + 20 * DAY + 1000).toISOString();
  f = findingsFor(rep, NOW).findings.find((x) => x.id === "cert.expiring");
  assert.equal(f.severity, "medium");
});

test("legacy TLS, weak suites and bad headers", () => {
  const rep = goodReport();
  Object.assign(rep.tls, {
    versions: { "TLS 1.3": false, "TLS 1.2": true, "TLS 1.1": true, "TLS 1.0": true },
    negotiated: { version: "TLS 1.2", cipher: "TLS_RSA_WITH_AES_128_GCM_SHA256", keyExchange: "RSA" },
    acceptsRsaKeyExchange: "TLS_RSA_WITH_AES_128_GCM_SHA256", accepts3DES: "TLS_RSA_WITH_3DES_EDE_CBC_SHA", acceptsRC4: "TLS_RSA_WITH_RC4_128_SHA",
    tls12: { dhBits: 1024, secureRenegotiation: false }, postQuantum: false, ocspStapled: false,
  });
  rep.http.headers = { server: "nginx/1.18.0", "access-control-allow-origin": "*", "access-control-allow-credentials": "true", "referrer-policy": "unsafe-url", "content-security-policy": "script-src 'self' 'unsafe-inline' 'unsafe-eval'" };
  rep.http.cookies = [{ name: "sid", secure: false, sameSite: null }];
  rep.http.httpRedirect = { status: 200, toHttps: false };
  const r = findingsFor(rep, NOW);
  const want = ["tls.v13.missing", "tls.v10.enabled", "tls.v11.enabled", "tls.negotiated.rsa", "tls.rsa_kx.accepted", "tls.3des.accepted",
    "tls.rc4.accepted", "tls.dh.weak", "tls.renegotiation.insecure", "tls.ocsp.missing", "headers.hsts.missing", "headers.csp.unsafe_inline",
    "headers.csp.unsafe_eval", "headers.nosniff.missing", "headers.clickjacking.missing", "headers.referrer.unsafe_url", "headers.version_leak",
    "headers.cors.wildcard_credentials", "cookie.insecure", "cookie.no_samesite", "http.redirect.missing"];
  for (const id of want) assert.ok(ids(r).includes(id), id);
  assert.ok(!ids(r).includes("tls.pq.missing")); // only reported when TLS 1.3 is supported
  assert.deepEqual(r.findings.find((f) => f.id === "tls.v13.missing").params, { negotiated: "TLS 1.2" });
  assert.deepEqual(r.findings.find((f) => f.id === "headers.version_leak").params, { header: "server", value: "nginx/1.18.0" });
  assert.equal(r.findings.find((f) => f.id === "http.redirect.missing").params.status, 200);
  assert.equal(r.score, 0);
  assert.equal(r.grade, "F");
  // Sorted by severity
  const order = ["critical", "high", "medium", "low", "info", "pass"];
  const sev = r.findings.map((f) => order.indexOf(f.severity));
  assert.deepEqual(sev, [...sev].sort((a, b) => a - b));
});

test("tls status variants", () => {
  const rep = goodReport();
  rep.certificate = null; rep.http = null;
  rep.tls = { status: "cloudflare" };
  assert.ok(ids(findingsFor(rep, NOW)).includes("tls.cloudflare.assumed"));
  rep.tls = { status: "blocked" };
  assert.ok(ids(findingsFor(rep, NOW)).includes("tls.blocked"));
  rep.tls = { status: "failed", error: "connection refused" };
  const f = findingsFor(rep, NOW).findings.find((x) => x.id === "tls.unreachable");
  assert.equal(f.severity, "high"); assert.deepEqual(f.params, { error: "connection refused" });
});

test("cert problems and untrusted", () => {
  const rep = goodReport();
  Object.assign(rep.certificate, { hostnameMatches: false, selfIssued: true, signatureAlgorithm: "sha1WithRSA", key: { type: "RSA", bits: 1024 }, sctEmbedded: 0, san: Array.from({ length: 12 }, (_, i) => `n${i}.com`) });
  rep.http = { error: "certificate has expired", certAcceptedByCloudflare: false, headers: {}, cookies: [] };
  const r = findingsFor(rep, NOW);
  for (const id of ["cert.name_mismatch", "cert.self_signed", "cert.weak_signature", "cert.weak_key", "cert.no_sct", "cert.untrusted"]) assert.ok(ids(r).includes(id), id);
  assert.equal(r.findings.find((f) => f.id === "cert.name_mismatch").params.names.length, 8);
  assert.ok(!ids(r).includes("http.unreachable"));
  assert.equal(r.grade, "F");
});

test("http fetch failure modes", () => {
  const rep = goodReport();
  rep.http = { error: "TLS handshake failed", tlsFetchFailed: true, headers: {}, cookies: [] };
  assert.ok(ids(findingsFor(rep, NOW)).includes("tls.fetch_failed"));
  rep.http = { error: "timeout", headers: {}, cookies: [] };
  const r = findingsFor(rep, NOW);
  assert.deepEqual(r.findings.find((f) => f.id === "http.unreachable").params, { error: "timeout" });
});

test("dns, domain, server, email findings", () => {
  const rep = goodReport();
  rep.dns = { aaaa: [], dnssec: false, caa: null, https: null };
  rep.domain = { domain: "a.com", ageDays: 5, expiresInDays: -3 };
  rep.server = { sameNetwork: false, browserIp: "1.1.1.1", resolvedIps: ["2.2.2.2"], browser: { asn: 1, provider: "X" }, resolved: { ip: "2.2.2.2", asn: 2, asName: "Y" } };
  rep.email = { domain: "a.com", spf: "v=spf1 +all", spfAll: "+all", dmarc: "v=DMARC1; p=none", dmarcPolicy: "none" };
  const r = findingsFor(rep, NOW);
  for (const id of ["dns.caa.missing", "dns.dnssec.missing", "dns.ipv6.missing", "domain.new", "domain.expiring", "server.network_mismatch", "email.spf.plus_all", "email.dmarc.none"]) assert.ok(ids(r).includes(id), id);
  assert.deepEqual(r.findings.find((f) => f.id === "domain.expiring").params, { days: 0 });
  assert.deepEqual(r.findings.find((f) => f.id === "server.network_mismatch").params,
    { browserIp: "1.1.1.1", browserAsn: 1, browserNet: "X", resolvedIp: "2.2.2.2", resolvedAsn: 2, resolvedNet: "Y" });
  rep.domain.ageDays = 100;
  assert.ok(ids(findingsFor(rep, NOW)).includes("domain.young"));
  rep.email = { domain: "a.com", spf: null, dmarc: null };
  const e = findingsFor(rep, NOW);
  assert.deepEqual(e.findings.find((f) => f.id === "email.spf.missing").params, { domain: "a.com" });
  assert.ok(ids(e).includes("email.dmarc.missing"));
});

test("platform domains and unavailable domains emit no domain findings", () => {
  const rep = goodReport();
  rep.domain = { name: "foo.github.io", platform: true, ageDays: null };
  assert.ok(!ids(findingsFor(rep, NOW)).some((i) => i.startsWith("domain.")));
  rep.domain = { domain: "a.com", error: "unavailable" };
  assert.ok(!ids(findingsFor(rep, NOW)).some((i) => i.startsWith("domain.")));
  rep.domain = { domain: "a.com", ageDays: null, expiresInDays: null };
  assert.ok(!ids(findingsFor(rep, NOW)).some((i) => i.startsWith("domain.")));
});

test("security.txt findings", () => {
  const rep = goodReport();
  rep.securityTxt = { present: false };
  assert.ok(ids(findingsFor(rep, NOW)).includes("http.security_txt.missing"));
  rep.securityTxt = { present: true, expired: true };
  assert.ok(ids(findingsFor(rep, NOW)).includes("http.security_txt.expired"));
});

test("grade thresholds", () => {
  assert.equal(gradeFor(95, false), "A+");
  assert.equal(gradeFor(94, false), "A");
  assert.equal(gradeFor(85, false), "A");
  assert.equal(gradeFor(70, false), "B");
  assert.equal(gradeFor(55, false), "C");
  assert.equal(gradeFor(40, false), "D");
  assert.equal(gradeFor(39, false), "F");
  assert.equal(gradeFor(100, true), "F");
});

test("all emitted ids are in the API.md table", async () => {
  const { readFile } = await import("node:fs/promises");
  const md = await readFile(new URL("../../docs/API.md", import.meta.url), "utf8").catch(() => null);
  if (!md) return; // docs not present next to the server
  const documented = new Set([...md.matchAll(/^\| `([a-z0-9_.]+)` \|/gm)].map((m) => m[1]));
  const src = await readFile(new URL("../src/findings.js", import.meta.url), "utf8");
  const used = new Set([...src.matchAll(/add\("[a-z]+", "[a-z]+", "([a-z0-9_.]+)"/g)].map((m) => m[1]));
  assert.ok(used.size > 50);
  for (const id of used) assert.ok(documented.has(id), "undocumented id " + id);
  for (const id of documented) if (/^(tls|cert|headers|cookie|http|dns|domain|server|email)\./.test(id)) assert.ok(used.has(id), "unused id " + id);
});
