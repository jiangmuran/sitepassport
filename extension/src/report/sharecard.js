// Draws a 1200×630 "passport page" share card (Open Graph size) onto a canvas.
import { faviconUrl } from "../shared/ui.js";

const TONE = { good: "#1FA863", warn: "#E0930F", bad: "#E5484D", unknown: "#93A39A", pending: "#93A39A" };
const WORD = { good: "VERIFIED", warn: "CAUTION", bad: "DENIED", unknown: "UNVERIFIED" };
const SERIF = '"Instrument Serif", Georgia, serif';
const TEXT = 'Geist, ui-sans-serif, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", Roboto, sans-serif';
const MONO = '"Geist Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const INK = "#0F2A20", INK2 = "#4F6359", INK3 = "#8B9B92", LINE = "#E3ECE6", JADE = "#0E8F6A";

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
  ctx.globalAlpha = 0.95; ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.globalAlpha = 0.06; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 0.95;
  ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 2; ctx.setLineDash([3, 4.5]); ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  const ring = `SITEPASSPORT · ${word} · `;
  ctx.font = `650 ${Math.round(r * 0.15)}px ${TEXT}`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const chars = [...ring];
  const rr = r * 0.8;
  const step = (Math.PI * 2) / chars.length;
  chars.forEach((ch, i) => {
    ctx.save(); ctx.rotate(-Math.PI / 2 + i * step); ctx.translate(rr, 0); ctx.rotate(Math.PI / 2); ctx.fillText(ch, 0, 0); ctx.restore();
  });
  ctx.font = `400 ${Math.round(r * (grade.length > 1 ? 0.78 : 0.92))}px ${SERIF}`;
  ctx.fillText(grade, 0, r * 0.08);
  ctx.restore();
}

export async function drawShareCard(canvas, m, { verdict, labels }) {
  await Promise.all([document.fonts.load(`400 40px ${SERIF}`), document.fonts.load(`650 20px ${TEXT}`), document.fonts.load(`450 20px ${MONO}`)]).catch(() => {});
  const W = 1200, H = 630;
  const ctx = canvas.getContext("2d");
  const tone = TONE[m.level] || TONE.unknown;

  // Backdrop: porcelain with mint light and a faint jade guilloche.
  ctx.fillStyle = "#F4F8F5"; ctx.fillRect(0, 0, W, H);
  for (const [gx, gy, gr, c] of [[W * 0.88, -40, 620, "rgba(170,232,203,.55)"], [0, H, 520, "rgba(226,245,234,.9)"]]) {
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr); g.addColorStop(0, c); g.addColorStop(1, "rgba(244,248,245,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  const guilloche = await load(chrome.runtime.getURL("assets/guilloche.svg"));
  if (guilloche) ctx.drawImage(await tinted(guilloche, W, H, JADE, 0.07), 0, 0);

  // Header line
  const mark = await load(chrome.runtime.getURL("assets/icons/icon48.png"));
  if (mark) ctx.drawImage(mark, 70, 30, 40, 40);
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  ctx.font = `650 30px ${TEXT}`; ctx.fillStyle = INK; ctx.fillText("Site", 120, 61);
  const sw = ctx.measureText("Site").width;
  ctx.fillStyle = JADE; ctx.fillText("Passport", 120 + sw, 61);
  ctx.textAlign = "right"; ctx.fillStyle = INK2; ctx.font = `560 22px ${TEXT}`;
  ctx.fillText(verdict + (m.grade ? "  ·  " + m.grade : ""), W - 74, 60);

  // Passport page
  const X = 64, Y = 92, PW = W - 128, PH = 466;
  ctx.save();
  ctx.shadowColor = "rgba(15,42,32,.16)"; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24;
  ctx.fillStyle = "#FCFDFB"; ctx.beginPath(); ctx.roundRect(X, Y, PW, PH, 30); ctx.fill();
  ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.roundRect(X, Y, PW, PH, 30); ctx.clip();
  if (guilloche) ctx.drawImage(await tinted(guilloche, PW, PH, JADE, 0.08), X + PW * 0.25, Y);
  const tg = ctx.createRadialGradient(X + PW, Y, 0, X + PW, Y, 520); tg.addColorStop(0, tone + "22"); tg.addColorStop(1, tone + "00");
  ctx.fillStyle = tg; ctx.fillRect(X, Y, PW, PH);
  ctx.restore();
  ctx.strokeStyle = LINE; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(X, Y, PW, PH, 30); ctx.stroke();

  // Top label row
  ctx.textAlign = "left"; ctx.fillStyle = INK3; ctx.font = `560 15px ${TEXT}`; ctx.letterSpacing = "2px";
  ctx.fillText("PASSPORT  ·  TYPE WEB  ·  CODE " + (m.cc || "—"), X + 46, Y + 46); ctx.letterSpacing = "0px";

  // Photo
  const px = X + 46, py = Y + 74;
  ctx.fillStyle = "#fff"; ctx.strokeStyle = LINE; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(px, py, 132, 132, 30); ctx.fill(); ctx.stroke();
  const fav = await load(faviconUrl("https://" + m.host + "/", 64));
  if (fav) ctx.drawImage(fav, px + 34, py + 34, 64, 64);
  ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(px + 84, py + 112, 58, 34, 10); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = `650 17px ${TEXT}`; ctx.textAlign = "center";
  ctx.fillText(m.cc || "··", px + 113, py + 135);

  // Host
  const tx = px + 166, maxW = PW - (tx - X) - 250;
  ctx.textAlign = "left"; ctx.fillStyle = INK; ctx.letterSpacing = "-1px";
  const host = fit(ctx, m.host, maxW, `650 {s}px ${TEXT}`, 52, 26);
  ctx.fillText(host, tx, py + 44); ctx.letterSpacing = "0px";

  // Fields 3×2
  const fields = [
    [labels.nationality, m.place, null], [labels.operator, m.operator, m.kind], [labels.born, m.born, m.bornSub],
    [labels.connection, m.tlsLabel, null], [labels.issuer, m.issuer, m.issuerSub], [labels.expires, m.expires, m.expiresSub],
  ];
  const colW = (X + PW - 250 - tx) / 3;
  fields.forEach(([label, value, sub], i) => {
    const fx = tx + (i % 3) * colW, fy = py + 104 + Math.floor(i / 3) * 78;
    ctx.fillStyle = INK3; ctx.font = `560 13px ${TEXT}`; ctx.letterSpacing = "1.5px";
    ctx.fillText(String(label).toUpperCase(), fx, fy); ctx.letterSpacing = "0px";
    ctx.fillStyle = INK;
    ctx.fillText(fit(ctx, value || labels.unknown, colW - 20, `600 {s}px ${TEXT}`, 22, 15), fx, fy + 30);
    if (sub) { ctx.fillStyle = INK3; ctx.fillText(fit(ctx, sub, colW - 20, `400 {s}px ${TEXT}`, 16, 12), fx, fy + 54); }
  });

  // Stamp
  if (m.grade) stamp(ctx, X + PW - 130, Y + 122, 92, tone, m.grade, WORD[m.level] || "VERIFIED");

  // MRZ
  ctx.strokeStyle = LINE; ctx.setLineDash([6, 6]); ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(X + 30, Y + PH - 98); ctx.lineTo(X + PW - 30, Y + PH - 98); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = INK3; ctx.font = `450 22px ${MONO}`; ctx.textAlign = "center";
  const step = (PW - 92) / 44;
  m.mrz.split("\n").forEach((line, row) => {
    [...line].forEach((ch, i) => ctx.fillText(ch, X + 46 + step * (i + 0.5), Y + PH - 56 + row * 34));
  });

  // Footer
  ctx.fillStyle = INK3; ctx.font = `500 18px ${TEXT}`; ctx.textAlign = "left";
  ctx.fillText(labels.score + "  ·  " + new Date().toISOString().slice(0, 10), 74, H - 30);
  ctx.textAlign = "right"; ctx.fillText(labels.tagline || "Check any site's passport → SitePassport", W - 74, H - 30);
}
