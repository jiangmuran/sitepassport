// shields.io-style flat SVG badge: "SitePassport | <grade>".
export const BADGE_COLORS = { "A+": "#22A447", A: "#22A447", B: "#D98A00", C: "#D98A00", D: "#E5484D", F: "#E5484D" };
const UNKNOWN_COLOR = "#879389";
const LABEL_COLOR = "#0B3D2E";

export const xmlEscape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);

// Rough Verdana 11px width estimate, good enough for short labels.
function textWidth(s) {
  let w = 0;
  for (const ch of String(s)) w += /[A-Z+]/.test(ch) ? 7.5 : /[a-z0-9]/.test(ch) ? 6.2 : 4;
  return Math.ceil(w);
}

export function renderBadge(grade, label = "SitePassport") {
  const value = grade && BADGE_COLORS[grade] ? grade : grade ? String(grade) : "unknown";
  const color = BADGE_COLORS[value] || UNKNOWN_COLOR;
  const lw = textWidth(label) + 12, vw = textWidth(value) + 12, w = lw + vw;
  const L = xmlEscape(label), V = xmlEscape(value);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="${L}: ${V}">` +
    `<title>${L}: ${V}</title>` +
    `<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>` +
    `<clipPath id="r"><rect width="${w}" height="20" rx="3" fill="#fff"/></clipPath>` +
    `<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="${LABEL_COLOR}"/><rect x="${lw}" width="${vw}" height="20" fill="${color}"/><rect width="${w}" height="20" fill="url(#s)"/></g>` +
    `<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" text-rendering="geometricPrecision" font-size="11">` +
    `<text x="${lw / 2}" y="15" fill="#010101" fill-opacity=".3">${L}</text><text x="${lw / 2}" y="14">${L}</text>` +
    `<text x="${lw + vw / 2}" y="15" fill="#010101" fill-opacity=".3">${V}</text><text x="${lw + vw / 2}" y="14">${V}</text></g></svg>`;
}
