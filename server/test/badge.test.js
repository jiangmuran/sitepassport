import { test } from "node:test";
import assert from "node:assert/strict";
import { renderBadge, xmlEscape } from "../src/badge.js";

test("xmlEscape", () => {
  assert.equal(xmlEscape(`<a href="x">&'</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;");
});

test("badge colors and text", () => {
  const a = renderBadge("A+");
  assert.match(a, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.ok(a.includes("#22A447") && a.includes(">A+<") && a.includes(">SitePassport<"));
  assert.ok(renderBadge("B").includes("#D98A00"));
  assert.ok(renderBadge("F").includes("#E5484D"));
  const u = renderBadge(null);
  assert.ok(u.includes("#879389") && u.includes(">unknown<"));
});

test("badge escapes injected text", () => {
  const s = renderBadge(`<script>alert("x")</script>`, `a&b`);
  assert.ok(!s.includes("<script>"));
  assert.ok(s.includes("&lt;script&gt;"));
  assert.ok(s.includes("a&amp;b"));
  assert.ok(s.includes("#879389"));
});
