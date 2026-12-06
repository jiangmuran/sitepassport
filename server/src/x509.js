// Minimal X.509 DER parser: enough fields for the audit report.
import { b64, hex, sha, td } from "./lib/bytes.js";
import { countSctList } from "./tls/records.js";
import { isIP } from "./net.js";

function der(buf, off) {
  const tag = buf[off];
  let len = buf[off + 1], hdr = 2;
  if (len & 0x80) { const n = len & 0x7f; len = 0; for (let i = 0; i < n; i++) len = len * 256 + buf[off + 2 + i]; hdr = 2 + n; }
  return { tag, off, start: off + hdr, end: off + hdr + len };
}
function kids(buf, node) { const out = []; let p = node.start; while (p < node.end) { const c = der(buf, p); out.push(c); p = c.end; } return out; }
function oid(buf, node) {
  const b = buf.subarray(node.start, node.end);
  const parts = [Math.floor(b[0] / 40), b[0] % 40];
  let v = 0;
  for (let i = 1; i < b.length; i++) { v = v * 128 + (b[i] & 0x7f); if (!(b[i] & 0x80)) { parts.push(v); v = 0; } }
  return parts.join(".");
}
const str = (buf, node) => td.decode(buf.subarray(node.start, node.end));
const NAME_OIDS = { "2.5.4.3": "CN", "2.5.4.10": "O", "2.5.4.11": "OU", "2.5.4.6": "C", "2.5.4.7": "L", "2.5.4.8": "ST" };
function parseName(buf, node) {
  const out = {};
  for (const set of kids(buf, node)) for (const atv of kids(buf, set)) {
    const [k, v] = kids(buf, atv);
    const key = NAME_OIDS[oid(buf, k)];
    if (key && !out[key]) out[key] = str(buf, v);
  }
  return out;
}
function parseTime(buf, node) {
  const s = str(buf, node);
  const m = node.tag === 0x17 ? s.match(/^(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?Z$/) : s.match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?Z$/);
  if (!m) return null;
  let y = Number(m[1]);
  if (node.tag === 0x17) y += y < 50 ? 2000 : 1900;
  return new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] || 0)));
}
const SIG_OIDS = {
  "1.2.840.113549.1.1.5": "sha1WithRSA", "1.2.840.113549.1.1.11": "sha256WithRSA", "1.2.840.113549.1.1.12": "sha384WithRSA",
  "1.2.840.113549.1.1.13": "sha512WithRSA", "1.2.840.113549.1.1.10": "RSASSA-PSS", "1.2.840.10045.4.1": "ecdsaWithSHA1",
  "1.2.840.10045.4.3.2": "ecdsaWithSHA256", "1.2.840.10045.4.3.3": "ecdsaWithSHA384", "1.2.840.10045.4.3.4": "ecdsaWithSHA512",
  "1.3.101.112": "Ed25519", "1.2.840.113549.1.1.4": "md5WithRSA",
};
const CURVES = { "1.2.840.10045.3.1.7": "P-256", "1.3.132.0.34": "P-384", "1.3.132.0.35": "P-521" };
// CA/Browser Forum certificate policy OIDs -> validation level code.
const POLICY_LEVEL = { "2.23.140.1.2.1": "DV", "2.23.140.1.2.2": "OV", "2.23.140.1.2.3": "IV", "2.23.140.1.1": "EV" };

// Returns the parsed certificate. `validation` is "DV" | "OV" | "IV" | "EV" | null.
export async function parseCert(buf) {
  const root = der(buf, 0);
  const [tbs, sigAlg] = kids(buf, root);
  const t = kids(buf, tbs);
  let i = t[0].tag === 0xa0 ? 1 : 0;
  const serial = t[i++]; i++; // skip the signature algorithm inside tbsCertificate
  const issuer = t[i++], validity = t[i++], subject = t[i++], spki = t[i++];
  const extsNode = t.find((n) => n.tag === 0xa3);
  const [nb, na] = kids(buf, validity);
  const [spkiAlg, spkiBits] = kids(buf, spki);
  const algKids = kids(buf, spkiAlg);
  const algOid = oid(buf, algKids[0]);
  let key = { type: "unknown" };
  if (algOid === "1.2.840.113549.1.1.1") {
    const inner = der(buf, spkiBits.start + 1);
    const mod = kids(buf, inner)[0];
    let s = mod.start; while (buf[s] === 0 && s < mod.end) s++;
    key = { type: "RSA", bits: (mod.end - s) * 8 };
  } else if (algOid === "1.2.840.10045.2.1") {
    const c = CURVES[oid(buf, algKids[1])] || "EC";
    key = { type: "ECDSA", curve: c, bits: c === "P-256" ? 256 : c === "P-384" ? 384 : c === "P-521" ? 521 : null };
  } else if (algOid === "1.3.101.112") key = { type: "Ed25519", bits: 256 };

  const sigOid = oid(buf, kids(buf, sigAlg)[0]);
  const cert = {
    subject: parseName(buf, subject), issuer: parseName(buf, issuer),
    serial: hex(buf.subarray(serial.start, serial.end)),
    notBefore: parseTime(buf, nb), notAfter: parseTime(buf, na),
    key, signatureAlgorithm: SIG_OIDS[sigOid] || sigOid,
    san: [], ipSan: [], sctEmbedded: 0, mustStaple: false, isCA: false, ocspUrl: null, validation: null,
    selfIssued: hex(buf.subarray(issuer.start, issuer.end)) === hex(buf.subarray(subject.start, subject.end)),
    sha256: hex(await sha("SHA-256", buf), ":").toUpperCase(),
    spkiSha256: b64(await sha("SHA-256", buf.subarray(spki.off, spki.end))),
  };
  if (extsNode) {
    for (const e of kids(buf, kids(buf, extsNode)[0])) {
      const ek = kids(buf, e);
      const id = oid(buf, ek[0]);
      const val = ek[ek.length - 1];
      try {
        if (id === "2.5.29.17") { // subjectAltName
          for (const g of kids(buf, der(buf, val.start))) {
            if (g.tag === 0x82) cert.san.push(str(buf, g));
            if (g.tag === 0x87) { const b = buf.subarray(g.start, g.end); cert.ipSan.push(b.length === 4 ? Array.from(b).join(".") : hex(b, ":")); }
          }
        } else if (id === "1.3.6.1.4.1.11129.2.4.2") { // embedded SCT list
          const inner = der(buf, val.start);
          cert.sctEmbedded = countSctList(buf.subarray(inner.start, inner.end));
        } else if (id === "1.3.6.1.5.5.7.1.24") { // TLS feature (must-staple)
          cert.mustStaple = buf.subarray(val.start, val.end).includes(5);
        } else if (id === "2.5.29.19") { // basicConstraints
          const bc = kids(buf, der(buf, val.start));
          cert.isCA = bc.length > 0 && bc[0].tag === 0x01 && buf[bc[0].start] !== 0;
        } else if (id === "1.3.6.1.5.5.7.1.1") { // authorityInfoAccess
          for (const ad of kids(buf, der(buf, val.start))) {
            const [m, loc] = kids(buf, ad);
            if (oid(buf, m) === "1.3.6.1.5.5.7.48.1" && loc.tag === 0x86) cert.ocspUrl = str(buf, loc);
          }
        } else if (id === "2.5.29.32") { // certificatePolicies
          for (const pi of kids(buf, der(buf, val.start))) {
            const lvl = POLICY_LEVEL[oid(buf, kids(buf, pi)[0])];
            if (lvl) cert.validation = lvl;
          }
        }
      } catch { /* one bad extension must not break the other fields */ }
    }
  }
  return cert;
}

export function hostMatches(host, cert) {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (isIP(h)) return cert.ipSan.includes(h);
  const names = cert.san.length ? cert.san : (cert.subject.CN ? [cert.subject.CN] : []);
  return names.some((n) => {
    n = n.toLowerCase();
    if (n === h) return true;
    if (n.startsWith("*.")) { const rest = n.slice(2); const i = h.indexOf("."); return i > 0 && h.slice(i + 1) === rest; }
    return false;
  });
}
