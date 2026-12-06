// Composes 1280×800 Chrome Web Store screenshots from raw UI captures (run scripts/screenshots.mjs first).
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const server = createServer((req, res) => {
  try { const f = resolve(root, decodeURIComponent(new URL(req.url, "http://x").pathname).slice(1)); const b = readFileSync(f); res.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}/`;

const SETS = {
  en: { dir: "en-light", shots: [
    { img: "popup-github-com.png", w: 380, h: "Every site's<br><em>passport</em>, one click away", s: "Server location, operator, domain age, certificate and TLS: the facts that matter, in plain words." },
    { img: "popup-expired-badssl-com.png", w: 380, h: "Red flags<br><em>before</em> you type", s: "Brand-new domains, look-alike addresses, expired certificates and weak encryption get flagged right on the toolbar icon." },
    { img: "report.png", w: 1152, layout: "wide", crop: 660, h: "A full security <em>passport</em>", s: "TLS versions and post-quantum key exchange, certificate, server, domain, security headers, DNS and email." },
    { img: "share-card.png", w: 740, h: "Got an A+?<br><em>Show it off</em>", s: "Download a share card or embed a live grade badge in your README." },
    { img: "options.png", w: 680, crop: 640, h: "Free server.<br><em>Or your own.</em>", s: "Use the free official server, or deploy the open-source Cloudflare Worker in five minutes. Only hostnames are ever sent." },
  ] },
  zh: { dir: "zh_CN-light", shots: [
    { img: "popup-github-com.png", w: 380, h: "每个网站的<br><em>护照</em>，一点就看", s: "服务器在哪、谁在运营、域名多老、证书和 TLS，用大白话讲清楚。" },
    { img: "popup-expired-badssl-com.png", w: 380, h: "输入密码前<br><em>先亮红灯</em>", s: "新注册域名、仿冒地址、过期证书、弱加密，工具栏图标直接提醒。" },
    { img: "report.png", w: 1152, layout: "wide", crop: 660, h: "完整的<em>安全护照</em>", s: "TLS 版本与后量子密钥交换、证书、服务器、域名、安全头、DNS 和邮件安全。" },
    { img: "share-card.png", w: 740, h: "拿到 A+？<br><em>晒出来</em>", s: "下载分享卡片，或者在 README 里嵌入实时评级徽章。" },
    { img: "options.png", w: 680, crop: 640, h: "官方服务器免费用<br><em>也能自部署</em>", s: "直接用免费的官方服务器，或者五分钟把开源 Worker 部署到你自己的 Cloudflare。只发送域名。" },
  ] },
};

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
for (const [lang, set] of Object.entries(SETS)) {
  const outDir = resolve(root, "store/screenshots", lang);
  mkdirSync(outDir, { recursive: true });
  for (const [i, s] of set.shots.entries()) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const q = new URLSearchParams({ img: `../screenshots/raw/${set.dir}/${s.img}`, h: s.h, s: s.s, w: s.w, ...(s.layout ? { layout: s.layout } : {}), ...(s.crop ? { crop: s.crop } : {}), lang });
    await page.goto(base + "store/promo/shot.html?" + q);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    const out = resolve(outDir, `${i + 1}.png`);
    await page.screenshot({ path: out });
    console.log("→", out);
    await page.close();
  }
}
await browser.close();
server.close();
