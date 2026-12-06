// URL → audit target, plus local (no-network) signals such as look-alike domains.

export function parseTarget(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const host = u.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
    if (!host) return null;
    const port = u.port ? Number(u.port) : (u.protocol === "https:" ? 443 : 80);
    return { scheme: u.protocol.slice(0, -1), host, port, key: host + ":" + port, url: u.href };
  } catch { return null; }
}

// The HTTPS endpoint we audit for a page. Plain-HTTP pages are audited on 443 so we can say
// whether the site *offers* HTTPS at all.
export function auditTarget(url) {
  const t = parseTarget(url);
  if (!t) return null;
  const port = t.scheme === "http" ? 443 : t.port;
  return { ...t, port, key: t.host + ":" + port };
}

export const isIP = (h) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":");
export function isPrivateHost(h) {
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".lan") || h.endsWith(".home.arpa")) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    const [a, b] = h.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (h.includes(":")) return h === "::1" || /^f[cd]/.test(h) || h.startsWith("fe80");
  return !h.includes("."); // intranet single-label names
}

// Hosts we never send to a server: IPs, private names, explicitly excluded.
export function checkable(t) {
  return t && !isIP(t.host) && !isPrivateHost(t.host);
}

// ── Punycode (RFC 3492) decoding, enough to show and inspect IDN labels ──
function decodeLabel(input) {
  const base = 36, tMin = 1, tMax = 26, skew = 38, damp = 700;
  const out = [];
  let i = 0, n = 128, bias = 72;
  let b = input.lastIndexOf("-");
  if (b < 0) b = 0;
  for (let j = 0; j < b; j++) out.push(input.charCodeAt(j));
  const adapt = (delta, numPoints, first) => {
    delta = first ? Math.floor(delta / damp) : delta >> 1;
    delta += Math.floor(delta / numPoints);
    let k = 0;
    while (delta > ((base - tMin) * tMax) >> 1) { delta = Math.floor(delta / (base - tMin)); k += base; }
    return k + Math.floor(((base - tMin + 1) * delta) / (delta + skew));
  };
  for (let idx = b > 0 ? b + 1 : 0; idx < input.length;) {
    const oldi = i;
    for (let w = 1, k = base; ; k += base) {
      if (idx >= input.length) throw new Error("bad punycode");
      const c = input.charCodeAt(idx++);
      const digit = c - 48 < 10 ? c - 22 : c - 65 < 26 ? c - 65 : c - 97 < 26 ? c - 97 : base;
      if (digit >= base) throw new Error("bad punycode");
      i += digit * w;
      const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
      if (digit < t) break;
      w *= base - t;
    }
    bias = adapt(i - oldi, out.length + 1, oldi === 0);
    n += Math.floor(i / (out.length + 1));
    i %= out.length + 1;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}
export function toUnicode(host) {
  return host.split(".").map((l) => {
    if (!l.startsWith("xn--")) return l;
    try { return decodeLabel(l.slice(4)); } catch { return l; }
  }).join(".");
}

const SCRIPTS = [
  ["latin", /[a-zÀ-ɏ]/i], ["cyrillic", /[Ѐ-ӿ]/], ["greek", /[Ͱ-Ͽ]/],
  ["armenian", /[԰-֏]/], ["han", /[一-鿿㐀-䶿]/], ["kana", /[぀-ヿ]/],
  ["hangul", /[가-힯]/], ["arabic", /[؀-ۿ]/], ["hebrew", /[֐-׿]/], ["thai", /[฀-๿]/],
];
const CONFUSABLE = /^[аеорсухіјѕԁԛԝһӏɑοѵ0-9-]+$/; // Cyrillic/Greek letters that look Latin

// Returns null, or { unicode, reason: "mixed-script" | "confusable" | "idn" }.
export function lookalike(host) {
  if (!host.split(".").some((l) => l.startsWith("xn--"))) return null;
  const unicode = toUnicode(host);
  for (const label of unicode.split(".")) {
    const found = new Set();
    for (const ch of label) for (const [name, re] of SCRIPTS) if (re.test(ch)) found.add(name);
    const cjkOk = [...found].every((s) => ["latin", "han", "kana", "hangul"].includes(s)); // e.g. Japanese + Latin is normal
    if (found.size > 1 && !cjkOk) return { unicode, reason: "mixed-script" };
    if (CONFUSABLE.test(label) && /[^\x00-\x7f]/.test(label)) return { unicode, reason: "confusable" };
  }
  return { unicode, reason: "idn" };
}
