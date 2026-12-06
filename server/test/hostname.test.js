import { test } from "node:test";
import assert from "node:assert/strict";
import { brandImpersonation, hostSignals } from "../src/hostname.js";
import { baseDomain, platformSuffix } from "../src/domain.js";

const where = (h) => (brandImpersonation(h) || {}).where || null;

test("brand impersonation: official domains and ccTLD variants are not flagged", () => {
  for (const h of ["paypal.com", "www.paypal.com", "login.microsoftonline.com", "appleid.apple.com", "www.icloud.com", "paypal.de",
    "www.amazon.co.jp", "mail.google.com", "www.google.com.br", "github.com", "foo.github.io", "www.alipay.com", "item.taobao.com",
    "www.icbc.com.cn", "kyfw.12306.cn", "outlook.live.com", "s3.amazonaws.com", "example.com", "pineapple.com", "purchase.example.org",
    "amazonas.gov.br", "appleinsider.com", "outlookindia.com", "www.mybank.co.uk"]) {
    assert.equal(brandImpersonation(h), null, h);
  }
});

test("brand impersonation: embedded official domain", () => {
  assert.deepEqual(brandImpersonation("paypal.com.account-verify.xyz"), { brand: "PayPal", official: "paypal.com", where: "embedded" });
  assert.equal(where("www.apple.com-id-locked.net"), "embedded");
  assert.equal(where("icbc.com.cn.secure-login.top"), "embedded");
  assert.equal(where("login.microsoftonline.com.evil.example"), "embedded");
});

test("brand impersonation: brand in the registrable domain", () => {
  assert.equal(where("paypal-secure-login.com"), "domain");
  assert.equal(where("appleid-support.net"), "domain");
  assert.equal(where("www.apple-support.co"), "domain");
  assert.equal(where("secure.paypalaccounts.info"), "domain");
  assert.equal(where("alipay-refund.cn"), "domain");
  assert.equal(where("my-taobao-shop.com"), "domain");
  assert.equal(where("paypal-login.pages.dev"), "domain"); // platform customer label
  assert.equal(where("paypal.github.io"), "domain");      // platform names are first-come, first-served
  assert.equal((brandImpersonation("microsoft-365-login.web.app") || {}).brand, "Microsoft");
});

test("brand impersonation: brand only in a subdomain", () => {
  assert.equal(where("apple.stackexchange.com"), "subdomain");
  assert.equal(where("paypal.example.org"), "subdomain");
  assert.equal(where("netflix-login.foo.vercel.app"), "subdomain");
});

test("hostSignals: depth, abused TLDs, platforms, IPs", () => {
  assert.deepEqual(hostSignals("www.example.com"), { ipHost: false, tld: "com", abusedTld: false, subdomainDepth: 1, platform: null, brand: null });
  assert.equal(hostSignals("a.b.c.d.example.com").subdomainDepth, 4);
  assert.equal(hostSignals("www.bbc.co.uk").subdomainDepth, 1);
  assert.equal(hostSignals("foo.github.io").subdomainDepth, 0);
  assert.equal(hostSignals("cheap-deals.top").abusedTld, true);
  assert.equal(hostSignals("example.TK.").tld, "tk");
  assert.deepEqual(hostSignals("foo.github.io").platform, { suffix: "github.io", kind: "hosting" });
  assert.deepEqual(hostSignals("myhome.duckdns.org").platform, { suffix: "duckdns.org", kind: "dynamic" });
  assert.deepEqual(hostSignals("abc-123.ngrok-free.app").platform, { suffix: "ngrok-free.app", kind: "dynamic" });
  assert.equal(hostSignals("github.io").platform, null);
  assert.equal(hostSignals("1.2.3.4").ipHost, true);
  assert.equal(hostSignals("2001:db8::1").ipHost, true);
});

test("dynamic DNS suffixes are platform suffixes", () => {
  assert.equal(baseDomain("x.myhome.duckdns.org"), "myhome.duckdns.org");
  assert.equal(platformSuffix("cam.hopto.org"), "hopto.org");
  assert.equal(platformSuffix("duckdns.org"), null);
});
