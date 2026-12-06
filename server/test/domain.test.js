import { test } from "node:test";
import assert from "node:assert/strict";
import { baseDomain, platformSuffix, platformDomain } from "../src/domain.js";

test("baseDomain", () => {
  assert.equal(baseDomain("github.com"), "github.com");
  assert.equal(baseDomain("www.github.com"), "github.com");
  assert.equal(baseDomain("a.b.example.org"), "example.org");
  assert.equal(baseDomain("www.example.com.cn"), "example.com.cn");
  assert.equal(baseDomain("www.gov.cn"), "www.gov.cn");
  assert.equal(baseDomain("bbc.co.uk"), "bbc.co.uk");
  assert.equal(baseDomain("www.bbc.co.uk"), "bbc.co.uk");
  assert.equal(baseDomain("shop.example.com.au"), "example.com.au");
  assert.equal(baseDomain("www.example.co.jp"), "example.co.jp");
  assert.equal(baseDomain("x.example.com.hk"), "example.com.hk");
  assert.equal(baseDomain("co.uk"), "co.uk");
  assert.equal(baseDomain("localhost"), "localhost");
});

test("platform suffixes", () => {
  assert.equal(baseDomain("foo.github.io"), "foo.github.io");
  assert.equal(baseDomain("a.foo.github.io"), "foo.github.io");
  assert.equal(platformSuffix("foo.github.io"), "github.io");
  assert.equal(platformSuffix("a.b.pages.dev"), "pages.dev");
  assert.equal(platformSuffix("my-app.vercel.app"), "vercel.app");
  assert.equal(platformSuffix("x.web.core.windows.net"), "web.core.windows.net");
  assert.equal(platformSuffix("github.io"), null); // the platform's own domain is a normal domain
  assert.equal(platformSuffix("github.com"), null);
  assert.equal(platformSuffix("www.example.co.uk"), null);
  assert.deepEqual(platformDomain("foo.github.io", "github.io"), { name: "foo.github.io", platform: true, suffix: "github.io", ageDays: null });
});
