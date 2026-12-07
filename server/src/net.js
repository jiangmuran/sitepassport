// IP utilities, Cloudflare ranges, Team Cymru ASN lookup, PTR and ipInfo.
import { answers, doh, txtJoin } from "./lib/doh.js";
import { memo } from "./lib/memo.js";
import { lookupGeo, geoProvider } from "./geo.js";
import { PROVIDERS, classify } from "./providers.js";

export const isIPv4 = (h) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h);
export const isIP = (h) => isIPv4(h) || h.includes(":");

// Strict syntax check for user-supplied IPs (the `ip` query parameter).
export function isValidIP(s) {
  if (typeof s !== "string" || !s) return false;
  if (isIPv4(s)) return s.split(".").every((x) => Number(x) <= 255 && String(Number(x)) === x);
  if (!/^[0-9a-f:.]+$/i.test(s) || !s.includes(":") || s.length > 45) return false;
  const dbl = s.split("::").length - 1;
  if (dbl > 1) return false;
  let parts = s.split(":");
  const last = parts[parts.length - 1];
  let groups = parts.length;
  if (last.includes(".")) { if (!isValidIP(last)) return false; groups += 1; parts = parts.slice(0, -1); }
  if (parts.some((p) => p.length > 4)) return false;
  return dbl ? groups <= 8 : groups === 8 && parts.every((p) => p.length > 0);
}

const CF_V4 = ["173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22"];
const CF_V6 = ["2400:cb00", "2606:4700", "2803:f800", "2405:b500", "2405:8100", "2a06:98c", "2c0f:f248"];
const ip4num = (ip) => ip.split(".").reduce((a, x) => a * 256 + Number(x), 0);
export function inCloudflare(ip) {
  if (ip.includes(":")) return CF_V6.some((p) => ip.toLowerCase().startsWith(p));
  const n = ip4num(ip);
  return CF_V4.some((c) => { const [b, bits] = c.split("/"); const size = 2 ** (32 - Number(bits)); const start = ip4num(b); return n >= start && n < start + size; });
}

export function expandIPv6(ip) {
  const [head, tail] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail !== undefined ? (tail ? tail.split(":") : []) : [];
  const fill = tail !== undefined ? new Array(8 - h.length - t.length).fill("0") : [];
  return [...h, ...fill, ...t].map((x) => x.padStart(4, "0")).join("");
}
export function reverseName(ip) {
  if (isIPv4(ip)) return ip.split(".").reverse().join(".");
  return expandIPv6(ip.toLowerCase()).split("").reverse().join(".");
}
export function isPublicIP(ip) {
  if (isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return !(a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224);
  }
  const x = ip.toLowerCase();
  return !(x === "::1" || x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe80") || x === "::");
}

export async function cymru(ip) {
  const zone = isIPv4(ip) ? ".origin.asn.cymru.com" : ".origin6.asn.cymru.com";
  const o = answers(await doh(reverseName(ip) + zone, "TXT"), 16).map(txtJoin)[0];
  if (!o) return null;
  const [asn, prefix, cc, registry, allocated] = o.split("|").map((s) => s.trim());
  const out = { asn: Number(asn.split(" ")[0]), prefix, registryCountry: cc || null, registry: registry || null, allocated: allocated || null, asName: null };
  try {
    const a = answers(await doh(`AS${out.asn}.asn.cymru.com`, "TXT"), 16).map(txtJoin)[0];
    if (a) out.asName = a.split("|").slice(4).join("|").trim() || null;
  } catch {}
  return out;
}

export async function ptr(ip) {
  try {
    const name = reverseName(ip) + (isIPv4(ip) ? ".in-addr.arpa" : ".ip6.arpa");
    const p = answers(await doh(name, "PTR"), 12)[0];
    return p ? p.replace(/\.$/, "") : null;
  } catch { return null; }
}

// ipInfo = { ip, asn, asName, prefix, registryCountry, ptr, provider, kind, geo }
async function ipInfoUncached(ip, { env, lang, withPtr }) {
  const [c, g, rdns] = await Promise.all([cymru(ip).catch(() => null), lookupGeo(ip, env, lang).catch(() => ({ geo: null, asn: null })), withPtr ? ptr(ip) : null]);
  const geo = g.geo;
  const asn = (c && c.asn) || g.asn || null;
  return {
    ip, asn, asName: (c && c.asName) || (geo && geo.org) || null, prefix: c ? c.prefix : null,
    registryCountry: c ? c.registryCountry : null, ptr: rdns || null,
    provider: PROVIDERS[asn] || null, kind: classify(asn, geo), geo,
  };
}

// Memoized for 6 h per ip / geo provider / language / PTR flag; only 10 min when geolocation failed,
// so a briefly rate-limited source doesn't leave the location blank for hours.
export function ipInfo(ip, { env = {}, lang = "en", withPtr = true, fresh = false } = {}) {
  const key = `ipinfo/${geoProvider(env)}/${lang}/${withPtr ? "ptr" : "noptr"}/${ip}`;
  return memo(key, (v) => (v && v.geo) || geoProvider(env) === "none" ? 6 * 3600 : 600, () => ipInfoUncached(ip, { env, lang, withPtr }), { fresh });
}
