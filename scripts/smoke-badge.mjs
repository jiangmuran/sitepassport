// End-to-end smoke test: load the unpacked extension in Chromium, visit real sites and check that
// the toolbar badge settles on a verdict (never stuck on "…"). Needs network and the official server.
// Usage: CHROME_PATH=/path/to/chromium node scripts/smoke-badge.mjs
import { chromium } from "playwright-core";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ext = resolve(dirname(fileURLToPath(import.meta.url)), "../extension");
const cases = [
  { url: "https://github.com/", expect: (b) => b.text === "1.3" },
  { url: "https://expired.badssl.com/", expect: (b) => !!b.text && b.text !== "…" }, // ERR when badssl.com is down
  { url: "http://http.badssl.com/", expect: (b) => b.text === "HTTP" },
];

const ctx = await chromium.launchPersistentContext("", { executablePath: process.env.CHROME_PATH, headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--headless=new"] });
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent("serviceworker");
let failed = 0;
for (const c of cases) {
  const page = await ctx.newPage();
  await page.goto(c.url, { waitUntil: "domcontentloaded" }).catch(() => {}); // cert errors still load the tab
  let b = null;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    b = await sw.evaluate(async (u) => {
      const tabs = await chrome.tabs.query({});
      const tab = tabs.find((x) => (x.url || x.pendingUrl || "").startsWith(u));
      if (!tab) return null;
      return { text: await chrome.action.getBadgeText({ tabId: tab.id }), title: await chrome.action.getTitle({ tabId: tab.id }) };
    }, c.url);
    if (b && c.expect(b)) break;
  }
  const ok = !!(b && c.expect(b));
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${c.url}  badge=${JSON.stringify(b && b.text)}  ${(b && b.title || "").split("\n")[1] || ""}`);
  await page.close();
}
await ctx.close();
process.exit(failed ? 1 : 0);
