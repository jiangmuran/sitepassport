// Render brand/store assets (SVG or HTML) to PNG with headless Chromium.
// Usage: node scripts/render.mjs            (renders everything in the job list)
// Needs playwright-core; set CHROME_PATH if Playwright's bundled Chromium is not installed.
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { extname } from "node:path";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const p = (...x) => resolve(root, ...x);

const jobs = [
  // Toolbar / store icons. Small sizes use a simplified mark for legibility.
  ...[16, 32, 48, 128].map((s) => ({ src: s <= 32 ? "brand/mark-small.svg" : "brand/mark.svg", out: `extension/assets/icons/icon${s}.png`, w: s, h: s })),
  { src: "brand/mark.svg", out: "store/images/icon-128.png", w: 128, h: 128 },
  { src: "brand/mark.svg", out: "store/images/logo-300.png", w: 300, h: 300 },
  { src: "brand/logo.svg", out: "brand/logo.png", w: 1120, h: 256, scale: 2 },
  { src: "brand/logo-dark.svg", out: "brand/logo-dark.png", w: 1120, h: 256, scale: 2 },
  { src: "store/promo/small-tile.html", out: "store/images/promo-small-440x280.png", w: 440, h: 280 },
  { src: "store/promo/marquee.html", out: "store/images/promo-marquee-1400x560.png", w: 1400, h: 560 },
  { src: "store/promo/social.html", out: "store/images/social-1280x640.png", w: 1280, h: 640 },
];

// ES modules don't load over file://, so serve the repo over HTTP.
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json" };
const server = createServer((req, res) => {
  try {
    const f = p(decodeURIComponent(new URL(req.url, "http://x").pathname).slice(1));
    if (!f.startsWith(root)) throw new Error("outside");
    const body = readFileSync(f);
    res.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}/`;

const only = process.argv[2];
const lang = process.argv[3] || "";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
for (const j of jobs) {
  if (only && !j.out.includes(only)) continue;
  const page = await browser.newPage({ viewport: { width: j.w, height: j.h }, deviceScaleFactor: 1 });
  const file = p(j.src);
  if (j.src.endsWith(".svg")) {
    const svg = readFileSync(file, "utf8");
    const font = "data:font/woff2;base64," + readFileSync(p("extension/assets/fonts/geist-latin-wght-normal.woff2")).toString("base64");
    await page.setContent(`<!doctype html><style>@font-face{font-family:'Geist';src:url('${font}') format('woff2');font-weight:100 900}
      html,body{margin:0;background:transparent}svg{display:block;width:${j.w}px;height:${j.h}px}</style>${svg}`);
  } else {
    await page.goto(base + j.src + (lang ? "?lang=" + lang : ""));
    await page.waitForTimeout(300);
  }
  await page.evaluate(async () => { await document.fonts.load("650 62px Geist"); await document.fonts.ready; });
  mkdirSync(dirname(p(j.out)), { recursive: true });
  const out = lang ? j.out.replace(/\.png$/, `-${lang}.png`) : j.out;
  await page.screenshot({ path: p(out), omitBackground: true });
  console.log("rendered", out);
  await page.close();
}
await browser.close();
server.close();
