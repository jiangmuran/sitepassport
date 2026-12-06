// Generates the passport "security print" pattern (guilloche) used behind passport cards.
// Output is a single-color SVG used as a CSS mask, so the UI can tint it per status/theme.
import { writeFileSync } from "node:fs";

const W = 600, H = 360;
const paths = [];
const f = (n) => n.toFixed(1);

// Rosette: overlapping hypotrochoids centred on the right.
function rosette(cx, cy, R, r, d, turns, steps = 1600) {
  let p = "";
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2 * turns;
    const x = cx + (R - r) * Math.cos(t) + d * Math.cos(((R - r) / r) * t);
    const y = cy + (R - r) * Math.sin(t) - d * Math.sin(((R - r) / r) * t);
    p += (i ? "L" : "M") + f(x) + " " + f(y);
  }
  return p;
}
// Two interleaved rosettes; the inner one keeps only a small eye at the centre.
paths.push(rosette(460, 170, 128, 23, 78, 23, 2400));
paths.push(rosette(460, 170, 168, 41, 46, 41, 2400));
paths.push(rosette(460, 170, 34, 7, 24, 7, 900));

// Wave band: stacked phase-shifted sines across the page.
for (let k = 0; k < 14; k++) {
  let p = "";
  for (let x = 0; x <= W; x += 4) {
    const y = 250 + k * 6 + 10 * Math.sin(x / 38 + k * 0.45) + 4 * Math.sin(x / 13 + k);
    p += (x ? "L" : "M") + f(x) + " " + f(y);
  }
  paths.push(p);
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMaxYMid slice"><g fill="none" stroke="#000" stroke-width="0.55">${paths.map((d) => `<path d="${d}"/>`).join("")}</g></svg>`;
writeFileSync(new URL("../extension/assets/guilloche.svg", import.meta.url), svg);
console.log("guilloche.svg", svg.length, "bytes");
