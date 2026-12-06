// "Changed since your last visit": compact per-site snapshots and the diff between them.
// Pure module: no chrome.* and no DOM, so it runs under node --test.
//
// A snapshot record looks like
//   { tls, ip, asn, net, cc, src, issuer, fp, serial, exp,     ← last observed values (src: "browser" | "dns")
//     known: { tls:[], asn:[], cc:[], issuer:[] },             ← values seen before (newest first)
//     visits, first, seen,                                     ← counters / LRU timestamp
//     change: { at, items, dismissed? } }                      ← last notable change, if any
// Network and TLS fields come from /v1/quick. /v1/quick carries no certificate, so the
// certificate fields come from /v1/audit (and from /v1/quick if the server ever adds them).

export const PASSPORT_MAX = 500;        // hosts kept, least recently seen evicted first
export const KNOWN_MAX = 4;             // remembered values per field
export const NOTIFY_MIN_VISITS = 3;     // don't alert on sites the user barely knows
export const CHANGE_SHOW_MS = 7 * 86400000;
export const CHANGE_MERGE_MS = 3600000;

const TLS_RANK = { "TLS 1.0": 1, "TLS 1.1": 2, "TLS 1.2": 3, "TLS 1.3": 4 };
const KNOWN_FIELDS = ["tls", "asn", "cc", "issuer"];

const norm = (v) => (v === null || v === undefined ? "" : String(v).trim().toLowerCase());
const present = (v) => v !== null && v !== undefined && v !== "";

function compact(o) {
  const out = {};
  for (const [k, v] of Object.entries(o)) if (present(v)) out[k] = v;
  return out;
}

export function issuerOf(cert) {
  const i = cert && cert.issuer;
  if (!i) return null;
  return typeof i === "string" ? i : (i.O || i.CN || null);
}

function certFields(cert) {
  if (!cert) return {};
  return { issuer: issuerOf(cert), fp: cert.sha256 || null, serial: cert.serial || null, exp: cert.notAfter || null };
}

/** /v1/quick result → snapshot fields. */
export function snapshotFromQuick(q) {
  if (!q || q.error) return null;
  const s = q.server || {};
  const tls = q.tls || {};
  return compact({
    tls: tls.status === "ok" ? tls.version : tls.status === "cloudflare" ? "TLS 1.3" : null,
    ip: s.ip, asn: s.asn, net: s.provider || s.asName, cc: s.countryCode, src: s.source,
    ...certFields(q.certificate),
  });
}

/** /v1/audit result → certificate fields only (network fields stay owned by /v1/quick). */
export function snapshotFromAudit(a) {
  if (!a || a.error || !a.certificate) return null;
  return compact(certFields(a.certificate));
}

function isKnown(prev, field, value) {
  const k = prev.known && prev.known[field];
  return Array.isArray(k) && k.map(norm).includes(norm(value));
}

/**
 * Compare a previous record with newly observed fields.
 * Only fields present on both sides are compared.
 * @returns {Array<{field:string, from:any, to:any, notable:boolean, fromNet?:string, toNet?:string}>}
 */
export function diffSnapshots(prev, next) {
  const items = [];
  if (!prev || !next) return items;
  const both = (f) => present(prev[f]) && present(next[f]);
  const fresh = (f) => !isKnown(prev, f, next[f]); // a value seen before for this site isn't news

  // Certificate: another issuer is notable; same issuer with a new cert is a routine renewal.
  if (both("issuer") && norm(prev.issuer) !== norm(next.issuer)) {
    items.push({ field: "issuer", from: prev.issuer, to: next.issuer, notable: fresh("issuer") });
  } else if ((both("fp") && prev.fp !== next.fp) || (both("serial") && prev.serial !== next.serial)) {
    items.push({ field: "cert", from: prev.exp || null, to: next.exp || null, notable: false });
  }

  // The browser's IP and the server's own DNS answer can legitimately differ (geo-DNS, CDNs),
  // so a network difference between the two sources is shown but never alarming.
  const sameSrc = !both("src") || prev.src === next.src;
  const netFresh = (f) => sameSrc && fresh(f);

  if (both("cc") && norm(prev.cc) !== norm(next.cc)) items.push({ field: "country", from: prev.cc, to: next.cc, notable: netFresh("cc") });

  const asnChanged = both("asn") && Number(prev.asn) !== Number(next.asn);
  if (asnChanged) items.push({ field: "asn", from: prev.asn, to: next.asn, fromNet: prev.net || null, toNet: next.net || null, notable: netFresh("asn") });
  // A new IP inside the same network is everyday load balancing.
  if (both("ip") && prev.ip !== next.ip && !asnChanged) items.push({ field: "ip", from: prev.ip, to: next.ip, notable: false });

  if (both("tls") && TLS_RANK[prev.tls] && TLS_RANK[next.tls] && TLS_RANK[next.tls] !== TLS_RANK[prev.tls]) {
    const down = TLS_RANK[next.tls] < TLS_RANK[prev.tls];
    items.push({ field: down ? "tls" : "tlsUp", from: prev.tls, to: next.tls, notable: down && fresh("tls") });
  }
  return items;
}

/** Fold newly observed fields into a record. kind "visit" counts as a visit; "watch" (background recheck) doesn't. */
export function mergeSnapshot(prev, next, now, kind = "visit") {
  const rec = { ...(prev || {}), ...next };
  const known = { ...((prev && prev.known) || {}) };
  for (const f of KNOWN_FIELDS) {
    const vals = [prev && prev[f], next[f]].filter(present);
    if (!vals.length) continue;
    let list = Array.isArray(known[f]) ? [...known[f]] : [];
    for (const v of vals) list = [v, ...list.filter((x) => norm(x) !== norm(v))];
    known[f] = list.slice(0, KNOWN_MAX);
  }
  rec.known = known;
  rec.first = (prev && prev.first) || now;
  rec.seen = now;
  rec.visits = ((prev && prev.visits) || 0) + (kind === "visit" ? 1 : 0);
  return rec;
}

/**
 * One observation: diff + merge. A notable diff becomes the record's `change`.
 * @returns {{record:object, items:Array, notable:Array}}
 */
export function observe(prev, next, now, kind = "visit") {
  if (!next || !Object.keys(next).length) return { record: prev, items: [], notable: [] };
  const items = diffSnapshots(prev, next);
  const notable = items.filter((i) => i.notable);
  const record = mergeSnapshot(prev, next, now, kind);
  if (notable.length) {
    // The quick check and the audit of one visit land seconds apart: fold them into one change.
    const open = prev && prev.change && !prev.change.dismissed && now - prev.change.at <= CHANGE_MERGE_MS ? prev.change.items : [];
    const fields = new Set(notable.map((i) => i.field));
    record.change = { at: now, items: [...open.filter((i) => !fields.has(i.field)), ...notable] };
  }
  return { record, items, notable };
}

/** The change to show for a record, or null when there is none / it was dismissed / it is stale. */
export function visibleChange(rec, now) {
  const c = rec && rec.change;
  if (!c || c.dismissed || !Array.isArray(c.items) || !c.items.length) return null;
  return now - c.at <= CHANGE_SHOW_MS ? c : null;
}

/** Desktop notification policy for a notable change seen on a visit or a watch recheck. */
export function shouldNotify(notable, visits, watched = false) {
  if (!notable || !notable.length) return false;
  if (watched) return true;
  return visits >= NOTIFY_MIN_VISITS && notable.some((i) => i.field === "issuer" || i.field === "country");
}

/** Insert/replace `key` and evict the least recently seen records beyond `max`. Returns a new map. */
export function upsertLRU(map, key, record, max = PASSPORT_MAX) {
  const out = { ...(map || {}), [key]: record };
  const keys = Object.keys(out);
  if (keys.length <= max) return out;
  keys.sort((a, b) => (out[a].seen || 0) - (out[b].seen || 0));
  for (const k of keys.slice(0, keys.length - max)) if (k !== key) delete out[k];
  return out;
}
