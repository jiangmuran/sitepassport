// Draws the toolbar icon: the passport booklet in the status color with a matching glyph.
// Verdicts are solid fills with a white glyph; the neutral brand state is a pale mint
// booklet with a jade glyph, so "no verdict yet" can never be mistaken for "safe".
export const COLORS = { good: "#1FA863", warn: "#E0930F", bad: "#E5484D", unknown: "#93A39A", brand: "#0E8F6A" };
const cache = new Map();

function draw(size, level) {
  const c = new OffscreenCanvas(size, size);
  const x = c.getContext("2d");
  const k = size / 32;
  x.scale(k, k);
  x.fillStyle = level === "brand" ? "#DDF4E9" : COLORS[level] || COLORS.brand;
  x.beginPath(); x.roundRect(4, 1, 24, 30, 6); x.fill();
  if (level === "brand") { x.strokeStyle = "#0E8F6A"; x.globalAlpha = 0.35; x.lineWidth = 1; x.beginPath(); x.roundRect(4.5, 1.5, 23, 29, 5.5); x.stroke(); x.globalAlpha = 1; }
  const glyph = level === "brand" ? "#0E8F6A" : "#fff";
  x.strokeStyle = glyph; x.lineWidth = 2.5; x.lineCap = "round"; x.lineJoin = "round";
  x.beginPath(); x.arc(16, 14, 7, 0, Math.PI * 2); x.stroke();
  x.beginPath();
  if (level === "good" || level === "brand") { x.moveTo(12.6, 14.2); x.lineTo(15, 16.6); x.lineTo(19.2, 12); }
  else if (level === "warn") { x.moveTo(16, 10.6); x.lineTo(16, 14.6); x.moveTo(16, 17.4); x.lineTo(16, 17.5); }
  else if (level === "bad") { x.moveTo(13.4, 11.4); x.lineTo(18.6, 16.6); x.moveTo(18.6, 11.4); x.lineTo(13.4, 16.6); }
  else { x.moveTo(12.8, 14); x.lineTo(12.9, 14); x.moveTo(16, 14); x.lineTo(16.1, 14); x.moveTo(19.2, 14); x.lineTo(19.3, 14); }
  x.stroke();
  x.globalAlpha = 0.88; x.fillStyle = glyph;
  x.beginPath(); x.roundRect(11, 24.5, 10, 2.4, 1.2); x.fill();
  return x.getImageData(0, 0, size, size);
}

export function iconData(level) {
  if (!cache.has(level)) cache.set(level, { 16: draw(16, level), 32: draw(32, level) });
  return cache.get(level);
}

export async function paint(tabId, { level, text = "", title }) {
  const ops = [
    chrome.action.setIcon({ tabId, imageData: iconData(level) }),
    chrome.action.setBadgeText({ tabId, text }),
  ];
  if (text) {
    ops.push(chrome.action.setBadgeBackgroundColor({ tabId, color: COLORS[level] || COLORS.unknown }));
    if (chrome.action.setBadgeTextColor) ops.push(chrome.action.setBadgeTextColor({ tabId, color: "#FFFFFF" }));
  }
  if (title) ops.push(chrome.action.setTitle({ tabId, title }));
  await Promise.all(ops).catch(() => {});
}

export const reset = (tabId) => paint(tabId, { level: "brand", text: "", title: "SitePassport" });
