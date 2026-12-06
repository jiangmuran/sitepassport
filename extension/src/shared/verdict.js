// One place that turns raw results into a verdict. Used by the toolbar icon, popup and report.
import { lookalike } from "./target.js";

const RANK = { good: 0, unknown: 1, warn: 2, bad: 3 };
export const worse = (a, b) => (RANK[b] > RANK[a] ? b : a);

// TLS status → level + short badge text.
export function tlsState(tls) {
  if (!tls) return { level: "unknown", badge: "", key: "tls.pending" };
  if (tls.status === "cloudflare") return { level: "good", badge: "1.3", key: "tls.cloudflare" };
  if (tls.status === "blocked") return { level: "unknown", badge: "?", key: "tls.blocked" };
  if (tls.status !== "ok") return { level: "bad", badge: "ERR", key: "tls.failed" };
  if (tls.version === "TLS 1.3") return { level: "good", badge: "1.3", key: tls.postQuantum ? "tls.v13pq" : "tls.v13" };
  if (tls.version === "TLS 1.2") {
    return tls.keyExchange === "RSA" ? { level: "bad", badge: "1.2!", key: "tls.v12rsa" } : { level: "warn", badge: "1.2", key: "tls.v12" };
  }
  return { level: "bad", badge: (tls.version || "?").replace(/^TLS\s*/, ""), key: "tls.legacy" };
}

/**
 * @param {{scheme:string, host:string}} target
 * @param {object|null} quick  /v1/quick result
 * @param {object|null} audit  /v1/audit result
 * @returns {{level:string, reasons:Array<{key:string, level:string, params?:object}>, badge:string, tls:object, grade:string|null}}
 */
export function verdict(target, quick, audit) {
  const reasons = [];
  const add = (level, key, params) => reasons.push({ level, key, params });

  if (target.scheme === "http") add("bad", "r.http");
  const look = lookalike(target.host);
  if (look && look.reason !== "idn") add("bad", "r.lookalike", { unicode: look.unicode });

  // Server-side hostname signals (brand impersonation, dynamic DNS, raw IP), present in quick and audit.
  const hs = (audit && audit.hostSignals) || (quick && quick.hostSignals) || null;
  if (hs && hs.brand && (hs.brand.where === "embedded" || hs.brand.where === "domain")) add("bad", "r.brand", { brand: hs.brand.brand, official: hs.brand.official || "" });
  if (hs && hs.platform && hs.platform.kind === "dynamic") add("warn", "r.dynamicDns", { suffix: hs.platform.suffix });

  const tls = (audit && audit.tls && audit.tls.negotiated)
    ? { status: "ok", ...audit.tls.negotiated, postQuantum: !!audit.tls.postQuantum }
    : (audit && audit.tls) || (quick && quick.tls) || null;
  const ts = tlsState(tls);
  if (target.scheme === "https" && tls) {
    if (ts.key === "tls.failed") add("bad", "r.tlsFailed", { error: tls.alert || tls.error || "" });
    else if (ts.key === "tls.v12rsa") add("bad", "r.noPfs");
    else if (ts.key === "tls.legacy") add("bad", "r.legacyTls", { version: tls.version });
    else if (ts.key === "tls.v12") add("warn", "r.tls12");
  }

  const dom = (audit && audit.domain && !audit.domain.error ? audit.domain : null) || (quick && quick.domain) || null;
  const age = dom ? dom.ageDays : null;
  if (age !== null && age !== undefined && age < 30) add("bad", "r.newDomain", { days: age });

  if (audit && audit.summary) {
    if (audit.summary.critical) add("bad", "r.critical", { n: audit.summary.critical });
    else if (audit.summary.high) add("warn", "r.high", { n: audit.summary.high });
  }

  reasons.sort((a, b) => RANK[b.level] - RANK[a.level]);
  let level = target.scheme === "http" ? "bad" : (tls ? ts.level : "unknown");
  for (const r of reasons) level = worse(level, r.level);
  if (!reasons.length && level === "good") add("good", tls && tls.postQuantum ? "r.goodPq" : "r.good");

  // Short badge text: the most important thing first.
  let badge = ts.badge;
  if (target.scheme === "http") badge = "HTTP";
  else if (reasons.some((r) => r.key === "r.lookalike")) badge = "IDN!";
  else if (reasons.some((r) => r.key === "r.brand")) badge = "FAKE";
  else if (reasons.some((r) => r.key === "r.newDomain")) badge = "NEW";

  return { level, reasons, badge, tls, tlsKey: ts.key, grade: audit ? audit.grade : null, domain: dom };
}

export function gradeLevel(g) {
  if (!g) return "unknown";
  if (g.startsWith("A")) return "good";
  if (g === "B" || g === "C") return "warn";
  return "bad";
}

// Best server descriptor from quick or audit.
export function serverOf(quick, audit) {
  const s = audit && audit.server;
  const x = s && (s.browser || s.resolved);
  if (x) {
    const g = x.geo || {};
    return { ip: x.ip, asn: x.asn, asName: x.asName, provider: x.provider, kind: x.kind, countryCode: g.countryCode || x.registryCountry || null, country: g.country || null, region: g.region || null, city: g.city || null, cdn: s.cdn || null, source: s.browser ? "browser" : "dns" };
  }
  return quick && quick.server ? { ...quick.server, cdn: null } : null;
}
