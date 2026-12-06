import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import en from "../src/shared/locales/en.js";
import zh from "../src/shared/locales/zh_CN.js";

test("every locale has the same keys", () => {
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort());
});

test("placeholders match across locales", () => {
  const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const k of Object.keys(en)) assert.equal(ph(zh[k]), ph(en[k]), k);
});

test("every finding id in docs/API.md has a translation", () => {
  const api = readFileSync(new URL("../../docs/API.md", import.meta.url), "utf8");
  const ids = [...api.matchAll(/^\| `([a-z0-9_.]+)` \|/gm)].map((m) => m[1]).filter((id) => /^(tls|cert|headers|cookie|http|dns|domain|server|email)\./.test(id));
  assert.ok(ids.length > 50, "found ids: " + ids.length);
  for (const id of ids) assert.ok(en["f." + id], "missing en f." + id);
});
