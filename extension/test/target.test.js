import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTarget, auditTarget, toUnicode, lookalike, checkable, isPrivateHost } from "../src/shared/target.js";

test("parseTarget handles schemes, ports and IPv6", () => {
  assert.deepEqual(parseTarget("https://Example.com/a?b").key, "example.com:443");
  assert.equal(parseTarget("http://example.com:8080/").port, 8080);
  assert.equal(parseTarget("chrome://settings"), null);
  assert.equal(parseTarget("https://[2001:db8::1]/").host, "2001:db8::1");
});

test("auditTarget audits HTTPS on 443 for plain-HTTP pages", () => {
  const t = auditTarget("http://example.com/");
  assert.equal(t.scheme, "http");
  assert.equal(t.port, 443);
});

test("punycode decoding", () => {
  assert.equal(toUnicode("xn--mnchen-3ya.de"), "münchen.de");
  assert.equal(toUnicode("xn--fiqs8s.cn"), "中国.cn");
  assert.equal(toUnicode("example.com"), "example.com");
});

test("look-alike detection", () => {
  assert.equal(lookalike("example.com"), null);
  // "аpple.com" with Cyrillic а
  const r = lookalike("xn--pple-43d.com");
  assert.equal(r.unicode, "аpple.com");
  assert.equal(r.reason, "mixed-script");
  // all-Cyrillic confusable "раураl" (paypal look-alike)
  assert.equal(lookalike("xn--80aa0cbo65f.com").reason, "confusable");
  // Legit IDN
  assert.equal(lookalike("xn--mnchen-3ya.de").reason, "idn");
  assert.equal(lookalike("xn--fiqs8s.cn").reason, "idn");
});

test("private and IP hosts are never checked", () => {
  for (const h of ["localhost", "192.168.1.1", "10.0.0.8", "nas.local", "printer", "::1"]) assert.equal(isPrivateHost(h) || !checkable({ host: h }), true, h);
  assert.equal(checkable({ host: "8.8.8.8" }), false);
  assert.equal(checkable({ host: "example.com" }), true);
});
