import { test } from "node:test";
import assert from "node:assert/strict";
import { altSvcH3, httpAudit, httpRedirect, parseHsts, siteOf } from "../src/web.js";
import { parseMtaStsPolicy } from "../src/dns.js";

// Minimal fetch stub: url -> { status, headers }.
function withFetch(routes, fn) {
  const real = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, opts = {}) => {
    seen.push(String(url));
    assert.equal(opts.redirect, "manual");
    const r = routes[String(url)];
    if (!r) throw new Error("unexpected fetch " + url);
    if (r instanceof Error) throw r;
    return new Response(null, { status: r.status, headers: r.headers || {} });
  };
  return fn(seen).finally(() => { globalThis.fetch = real; });
}

test("parseHsts and preload readiness", () => {
  assert.equal(parseHsts(null), null);
  assert.deepEqual(parseHsts("max-age=63072000; includeSubDomains; preload"), { maxAge: 63072000, includeSubDomains: true, preload: true, preloadReady: true });
  assert.equal(parseHsts("max-age=31536000; includeSubDomains").preloadReady, false);
  assert.equal(parseHsts("max-age=86400; includeSubDomains; preload").preloadReady, false);
  assert.equal(parseHsts('max-age="31536000";includesubdomains;PRELOAD').preloadReady, true);
});

test("altSvcH3", () => {
  assert.equal(altSvcH3('h3=":443"; ma=86400'), true);
  assert.equal(altSvcH3('h2=":443", h3-29=":443"'), true);
  assert.equal(altSvcH3('h2=":443"'), false);
  assert.equal(altSvcH3("clear"), false);
  assert.equal(altSvcH3(undefined), false);
});

test("siteOf", () => {
  assert.equal(siteOf("www.Example.com"), "example.com");
  assert.equal(siteOf("1.2.3.4"), "1.2.3.4");
});

test("httpRedirect follows same-site http hops and stops at https", () => withFetch({
  "http://example.com/": { status: 301, headers: { location: "http://www.example.com/" } },
  "http://www.example.com/": { status: 302, headers: { location: "https://www.example.com/" } },
}, async (seen) => {
  const r = await httpRedirect("example.com");
  assert.equal(r.toHttps, true);
  assert.equal(r.status, 301);
  assert.equal(r.location, "http://www.example.com/");
  assert.equal(r.hops.length, 2);
  assert.equal(r.crossSite, false);
  assert.equal(r.finalUrl, "https://www.example.com/");
  assert.equal(seen.length, 2); // the https target itself is not fetched
}));

test("httpRedirect: no upgrade, cross-site, errors", async () => {
  await withFetch({ "http://a.com/": { status: 200 } }, async () => {
    const r = await httpRedirect("a.com");
    assert.equal(r.toHttps, false); assert.equal(r.status, 200); assert.equal(r.crossSite, false);
  });
  await withFetch({ "http://a.com/": { status: 302, headers: { location: "https://other.net/landing" } } }, async () => {
    const r = await httpRedirect("a.com");
    assert.equal(r.toHttps, true); assert.equal(r.crossSite, true);
  });
  await withFetch({ "http://a.com/": new Error("connection refused") }, async () => {
    assert.deepEqual(await httpRedirect("a.com"), { error: "connection refused" });
  });
});

test("httpAudit follows same-site HTTPS redirects and records cross-site exits", () => withFetch({
  "https://example.com/": { status: 301, headers: { location: "https://www.example.com/", "strict-transport-security": "max-age=63072000; includeSubDomains; preload" } },
  "https://www.example.com/": { status: 302, headers: { location: "https://login.other.org/?r=1", "alt-svc": 'h3=":443"; ma=86400', "x-frame-options": "DENY" } },
  "http://example.com/": { status: 301, headers: { location: "https://example.com/" } },
}, async () => {
  const h = await httpAudit("example.com", 443);
  assert.equal(h.chain.length, 2);
  assert.equal(h.finalUrl, "https://www.example.com/");
  assert.deepEqual(h.leaves, { url: "https://login.other.org/?r=1", host: "login.other.org", https: true, crossSite: true });
  assert.equal(h.headers["x-frame-options"], "DENY");
  assert.equal(h.hsts.preloadReady, true);
  assert.equal(h.http3, true);
  assert.equal(h.httpRedirect.toHttps, true);
}));

test("httpAudit records an HTTPS -> HTTP downgrade", () => withFetch({
  "https://a.com:8443/": { status: 302, headers: { location: "http://a.com/" } },
}, async () => {
  const h = await httpAudit("a.com", 8443);
  assert.deepEqual(h.leaves, { url: "http://a.com/", host: "a.com", https: false, crossSite: false });
  assert.equal(h.httpRedirect, null); // only checked on port 443
}));

test("parseMtaStsPolicy", () => {
  assert.deepEqual(parseMtaStsPolicy("version: STSv1\r\nmode: enforce\r\nmx: *.example.com\r\nmax_age: 604800\r\n"), { mode: "enforce", error: null });
  assert.deepEqual(parseMtaStsPolicy("version: STSv1\nmode: testing\n"), { mode: "testing", error: null });
  assert.deepEqual(parseMtaStsPolicy("<html>not found</html>"), { mode: null, error: "invalid policy" });
  assert.deepEqual(parseMtaStsPolicy("version: STSv1\nmode: bogus\n"), { mode: null, error: "invalid policy" });
});
