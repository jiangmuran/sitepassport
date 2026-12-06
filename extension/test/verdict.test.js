import { test } from "node:test";
import assert from "node:assert/strict";
import { verdict, tlsState, gradeLevel } from "../src/shared/verdict.js";

const https = { scheme: "https", host: "example.com" };
const q = (tls, domain = { name: "example.com", ageDays: 4000 }) => ({ tls, domain, server: null });

test("TLS 1.3 on an old domain is good", () => {
  const v = verdict(https, q({ status: "ok", version: "TLS 1.3", keyExchange: "(EC)DHE" }), null);
  assert.equal(v.level, "good");
  assert.equal(v.badge, "1.3");
});

test("TLS 1.2 with ECDHE is a warning, RSA is bad", () => {
  assert.equal(verdict(https, q({ status: "ok", version: "TLS 1.2", keyExchange: "ECDHE" }), null).level, "warn");
  const v = verdict(https, q({ status: "ok", version: "TLS 1.2", keyExchange: "RSA" }), null);
  assert.equal(v.level, "bad");
  assert.equal(v.badge, "1.2!");
});

test("brand-new domain overrides a good connection", () => {
  const v = verdict(https, q({ status: "ok", version: "TLS 1.3" }, { name: "example.com", ageDays: 3 }), null);
  assert.equal(v.level, "bad");
  assert.equal(v.badge, "NEW");
  assert.ok(v.reasons.some((r) => r.key === "r.newDomain" && r.params.days === 3));
});

test("platform domains don't trigger new-domain", () => {
  const v = verdict(https, q({ status: "ok", version: "TLS 1.3" }, { name: "github.io", platform: true, ageDays: null }), null);
  assert.equal(v.level, "good");
});

test("plain HTTP is bad even without server data", () => {
  const v = verdict({ scheme: "http", host: "example.com" }, null, null);
  assert.equal(v.level, "bad");
  assert.equal(v.badge, "HTTP");
});

test("look-alike host is flagged locally", () => {
  const v = verdict({ scheme: "https", host: "xn--pple-43d.com" }, null, null);
  assert.equal(v.level, "bad");
  assert.equal(v.badge, "IDN!");
});

test("cloudflare is assumed TLS 1.3, blocked is unknown", () => {
  assert.equal(tlsState({ status: "cloudflare" }).level, "good");
  assert.equal(tlsState({ status: "blocked" }).level, "unknown");
  assert.equal(tlsState({ status: "failed", error: "x" }).badge, "ERR");
});

test("audit with critical findings is bad, prefers negotiated TLS", () => {
  const audit = { grade: "F", summary: { critical: 1, high: 0 }, tls: { status: "ok", negotiated: { version: "TLS 1.3", keyExchange: "(EC)DHE" }, postQuantum: "X25519MLKEM768" }, domain: { ageDays: 5000 } };
  const v = verdict(https, null, audit);
  assert.equal(v.level, "bad");
  assert.equal(v.tlsKey, "tls.v13pq");
  assert.equal(gradeLevel("A+"), "good");
  assert.equal(gradeLevel("C"), "warn");
  assert.equal(gradeLevel("F"), "bad");
});

test("brand impersonation from hostSignals is bad with a FAKE badge", () => {
  const v = verdict({ scheme: "https", host: "paypal.com.secure-verify.top" },
    { tls: { status: "ok", version: "TLS 1.3" }, hostSignals: { brand: { brand: "PayPal", official: "paypal.com", where: "embedded" } } }, null);
  assert.equal(v.level, "bad");
  assert.equal(v.reasons[0].key, "r.brand");
  assert.equal(v.badge, "FAKE");
});

test("brand in a subdomain only does not change the verdict", () => {
  const v = verdict({ scheme: "https", host: "apple.stackexchange.com" },
    { tls: { status: "ok", version: "TLS 1.3" }, hostSignals: { brand: { brand: "Apple", official: "apple.com", where: "subdomain" } } }, null);
  assert.equal(v.level, "good");
});

test("dynamic DNS host is a warning", () => {
  const v = verdict({ scheme: "https", host: "x.duckdns.org" },
    { tls: { status: "ok", version: "TLS 1.3" }, hostSignals: { platform: { suffix: "duckdns.org", kind: "dynamic" } } }, null);
  assert.equal(v.level, "warn");
});
