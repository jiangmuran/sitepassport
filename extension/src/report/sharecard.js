// Draws a 1200×630 "passport page" share card (Open Graph size) onto a canvas.
import { faviconUrl } from "../shared/ui.js";

const TONE = { good: "#12A150", warn: "#D98A00", bad: "#E5484D", unknown: "#8A94A6", pending: "#8A94A6" };
const WORD = { good: "VERIFIED", warn: "CAUTION", bad: "DENIED", unknown: "UNVERIFIED" };
const DISPLAY = '"SP Display", "Arial Narrow", sans-serif';
const TEXT = 'ui-sans-serif, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", Roboto, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

const load = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

async function tinted(img, w, h, color, alpha) {
  const c = new OffscreenCanvas(w, h);
  const x = c.getContext("2d");
  const s = Math.max(w / img.width, h / img.height);
  x.drawImage(img, w - img.width * s, (h - img.height * s) / 2, img.width * s, img.height * s);
  x.globalCompositeOperation = "source-in";
  x.globalAlpha = alpha; x.fillStyle = color; x.fillRect(0, 0, w, h);
  return c;
}

function fit(ctx, text, maxW, font, start, min = 18) {
  let size = start;
  do { ctx.font = font.replace("{s}", size); if (ctx.measureText(text).width <= maxW) break; size -= 2; } while (size > min);
  let s = text;
  while (ctx.measureText(s).width > maxW && s.length > 3) s = s.slice(0, -2) + "…";
  return s;
}

function stamp(ctx, cx, cy, r, color, grade, word) {
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(-0.21);
  ctx.globalAlpha = 0.93; ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, r * 0.6, 0, Math.PI * 2); ctx.stroke();
  const ring = `SITEPASSPORT ★ ${word} ★ `;
  ctx.font = `800 ${Math.round(r * 0.2)}px ${DISPLAY}`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const chars = [...ring];
  const rr = r * 0.8;
  const step = (Math.PI * 2) / chars.length;
  chars.forEach((ch, i) => {
    ctx.save(); ctx.rotate(-Math.PI / 2 + i * step); ctx.translate(rr, 0); ctx.rotate(Math.PI / 2); ctx.fillText(ch, 0, 0); ctx.restore();
  });
  ctx.font = `800 ${Math.round(r * (grade.length > 1 ? 0.62 : 0.72))}px ${DISPLAY}`;
  ctx.fillText(grade, 0, r * 0.04);
  ctx.restore();
}

export async function drawShareCard(canvas, m, { verdict, labels }) {
  await Promise.all([document.fonts.load(`800 40px ${DISPLAY}`), document.fonts.load(`600 20px ${DISPLAY}`)]).catch(() => {});
  const W = 1200, H = 630;
  const ctx = canvas.getContext("2d");
  const tone = TONE[m.level] || TONE.unknown;

  // Backdrop: deep ink with a faint brand guilloche.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0B1020"); bg.addColorStop(1, "#1C2575");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const guilloche = await load(chrome.runtime.getURL("assets/guilloche.svg"));
  if (guilloche) ctx.drawImage(await tinted(guilloche, W, H, "#8391FF", 0.16), 0, 0);

  // Header line
  ctx.fillStyle = "#fff"; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  ctx.font = `800 34px ${DISPLAY}`; ctx.fillText("SITE", 74, 64);
  const sw = ctx.measureText("SITE").width;
  ctx.fillStyle = "#9AA6FF"; ctx.fillText("PASSPORT", 74 + sw, 64);
  ctx.textAlign = "right"; ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.font = `600 22px ${TEXT}`;
  ctx.fillText(verdict + (m.grade ? "  ·  " + m.grade : ""), W - 74, 62);

  // Passport page
  const X = 64, Y = 92, PW = W - 128, PH = 466;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = 40; ctx.shadowOffsetY = 16;
  ctx.fillStyle = "#FBF8F1"; ctx.beginPath(); ctx.roundRect(X, Y, PW, PH, 26); ctx.fill();
  ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.roundRect(X, Y, PW, PH, 26); ctx.clip();
  if (guilloche) ctx.drawImage(await tinted(guilloche, PW, PH, tone, 0.13), X, Y);
  ctx.fillStyle = tone; ctx.fillRect(X, Y, 10, PH);
  ctx.restore();

  // Top label row
  ctx.textAlign = "left"; ctx.fillStyle = "#8A93A6"; ctx.font = `600 17px ${DISPLAY}`;
  ctx.fillText("PASSPORT  ·  TYPE WEB  ·  CODE " + (m.cc || "—"), X + 46, Y + 46);

  // Photo
  const px = X + 46, py = Y + 74;
  ctx.fillStyle = "#fff"; ctx.strokeStyle = "#ECE5D6"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(px, py, 132, 160, 14); ctx.fill(); ctx.stroke();
  const fav = await load(faviconUrl("https://" + m.host + "/", 64));
  if (fav) ctx.drawImage(fav, px + 34, py + 30, 64, 64);
  ctx.fillStyle = "#8A93A6"; ctx.font = `800 24px ${DISPLAY}`; ctx.textAlign = "center";
  ctx.fillText(m.cc || "···", px + 66, py + 140);

  // Host
  const tx = px + 166, maxW = PW - (tx - X) - 250;
  ctx.textAlign = "left"; ctx.fillStyle = "#0B1020";
  const host = fit(ctx, m.host, maxW, `750 {s}px ${TEXT}`, 50, 26);
  ctx.fillText(host, tx, py + 44);

  // Fields 3×2
  const fields = [
    [labels.nationality, m.place, null], [labels.operator, m.operator, m.kind], [labels.born, m.born, m.bornSub],
    [labels.connection, m.tlsLabel, null], [labels.issuer, m.issuer, m.issuerSub], [labels.expires, m.expires, m.expiresSub],
  ];
  const colW = (X + PW - 250 - tx) / 3;
  fields.forEach(([label, value, sub], i) => {
    const fx = tx + (i % 3) * colW, fy = py + 104 + Math.floor(i / 3) * 78;
    ctx.fillStyle = "#8A93A6"; ctx.font = `600 16px ${DISPLAY}`;
    ctx.fillText(String(label).toUpperCase(), fx, fy);
    ctx.fillStyle = "#0B1020";
    ctx.fillText(fit(ctx, value || labels.unknown, colW - 20, `650 {s}px ${TEXT}`, 22, 15), fx, fy + 30);
    if (sub) { ctx.fillStyle = "#4A5468"; ctx.fillText(fit(ctx, sub, colW - 20, `400 {s}px ${TEXT}`, 16, 12), fx, fy + 54); }
  });

  // Stamp
  if (m.grade) stamp(ctx, X + PW - 130, Y + 122, 92, tone, m.grade, WORD[m.level] || "VERIFIED");

  // MRZ
  ctx.strokeStyle = "#E3DCCB"; ctx.setLineDash([8, 7]); ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(X + 30, Y + PH - 98); ctx.lineTo(X + PW - 30, Y + PH - 98); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = "#4A5468"; ctx.font = `500 24px ${MONO}`; ctx.textAlign = "center";
  const step = (PW - 92) / 44;
  m.mrz.split("\n").forEach((line, row) => {
    [...line].forEach((ch, i) => ctx.fillText(ch, X + 46 + step * (i + 0.5), Y + PH - 56 + row * 34));
  });

  // Footer
  ctx.fillStyle = "rgba(255,255,255,.62)"; ctx.font = `500 19px ${TEXT}`; ctx.textAlign = "left";
  ctx.fillText(labels.score + "  ·  " + new Date().toISOString().slice(0, 10), 74, H - 30);
  ctx.textAlign = "right"; ctx.fillText("Check any site's passport → SitePassport", W - 74, H - 30);
}
