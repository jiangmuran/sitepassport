// Drives the real extension in Chromium against a local server and captures UI screenshots.
//   1. cd server && npx wrangler dev --port 8788
//   2. CHROME_PATH=/path/to/chrome node scripts/screenshots.mjs [en|zh] [dark]
import { chromium } from "playwright-core";
import { mkdirSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ext = resolve(root, "extension");
const lang = process.argv[2] === "zh" ? "zh_CN" : "en";
const theme = process.argv[3] === "dark" ? "dark" : "light";
const SERVER = process.env.SP_SERVER || "http://localhost:8788";
const out = resolve(root, "store/screenshots/raw", `${lang}-${theme}`);
mkdirSync(out, { recursive: true });
const profile = resolve(tmpdir(), "sp-profile-" + Date.now());

const ctx = await chromium.launchPersistentContext(profile, {
  executablePath: process.env.CHROME_PATH || undefined,
  headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, `--lang=${lang === "zh_CN" ? "zh-CN" : "en-US"}`],
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 2,
  locale: lang === "zh_CN" ? "zh-CN" : "en-US",
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent("serviceworker");
const id = new URL(sw.url()).host;
const E = (p) => `chrome-extension://${id}/${p}`;
await sw.evaluate(({ SERVER, lang, theme }) => chrome.storage.local.set({ server: "custom", customUrl: SERVER, onboarded: true, language: lang, theme }), { SERVER, lang, theme });
for (const p of ctx.pages()) if (p.url().includes("welcome")) await p.close();

async function shotPopup(url, name) {
  const site = await ctx.newPage();
  await site.goto(url, { waitUntil: "domcontentloaded" }).catch(() => {});
  await site.waitForTimeout(1500);
  const tabId = await sw.evaluate(async (host) => (await chrome.tabs.query({})).find((t) => t.url && new URL(t.url).hostname.endsWith(host))?.id, new URL(url).hostname);
  const pop = await ctx.newPage();
  await pop.setViewportSize({ width: 380, height: 760 });
  await pop.goto(E(`src/popup/popup.html?tabId=${tabId}`));
  await pop.waitForSelector(".stamp, .err, .empty", { timeout: 60000 }).catch(() => {});
  await pop.waitForTimeout(700);
  const h = await pop.evaluate(() => document.body.scrollHeight);
  await pop.setViewportSize({ width: 380, height: h });
  await pop.screenshot({ path: resolve(out, `popup-${name}.png`) });
  console.log("popup", name, h);
  await pop.close(); await site.close();
}

const sites = (process.env.SP_SITES || "https://github.com/,https://expired.badssl.com/,http://neverssl.com/").split(",");
for (const u of sites) await shotPopup(u, new URL(u).hostname.replace(/\W/g, "-"));

const rep = await ctx.newPage();
await rep.goto(E("src/report/report.html?url=" + encodeURIComponent("https://github.com/")));
await rep.waitForSelector(".stamp", { timeout: 60000 }).catch(() => {});
await rep.waitForTimeout(800);
await rep.screenshot({ path: resolve(out, "report.png") });
await rep.screenshot({ path: resolve(out, "report-full.png"), fullPage: true });
await rep.click("text=" + (lang === "zh_CN" ? "分享卡片" : "Share card")).catch(() => {});
await rep.waitForTimeout(1200);
await rep.screenshot({ path: resolve(out, "share-dialog.png") });
const png = await rep.evaluate(() => document.getElementById("shareCanvas").toDataURL("image/png"));
(await import("node:fs")).writeFileSync(resolve(out, "share-card.png"), Buffer.from(png.split(",")[1], "base64"));
console.log("report");

const opt = await ctx.newPage();
await opt.goto(E("src/options/options.html"));
await opt.waitForTimeout(500);
await opt.screenshot({ path: resolve(out, "options.png"), fullPage: true });
const wel = await ctx.newPage();
await wel.goto(E("src/welcome/welcome.html"));
await wel.waitForTimeout(800);
await wel.screenshot({ path: resolve(out, "welcome.png") });
console.log("done →", out);
await ctx.close();
rmSync(profile, { recursive: true, force: true });
