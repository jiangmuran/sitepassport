// Shared visual components: passport card, grade stamp, route line, verdict banner, issue list.
import { h, icon } from "./dom.js";
import { t, findingText, fmtDate, fmtAge, fmtAgo, countryName, changeText } from "./i18n.js";
import { lookalike, toUnicode } from "./target.js";
import { serverOf, gradeLevel, worse } from "./verdict.js";

const SEV_ICON = { critical: "x", high: "x", medium: "alert", low: "info", info: "info", pass: "check" };
const LEVEL_ICON = { good: "check", warn: "alert", bad: "x", unknown: "info", pending: "info" };
const STAMP_WORD = { good: "VERIFIED", warn: "CAUTION", bad: "DENIED", unknown: "UNVERIFIED" };

export function verdictBanner(level, reasons, opts = {}) {
  const sub = opts.sub ?? (reasons && reasons.length ? t(reasons[0].key, reasons[0].params) : "");
  return h("div", { class: "verdict lv-" + level, role: "status" },
    h("div", { class: "v-ico" }, level === "pending" ? null : icon(LEVEL_ICON[level] || "info", 16)),
    h("div", { class: "v-head" }, t("v." + level)),
    sub ? h("div", { class: "v-sub" }, sub) : null);
}

export function stampSvg(grade, level, { pop = false, size = 82 } = {}) {
  const NS = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 100 100"); s.setAttribute("width", size); s.setAttribute("height", size);
  s.setAttribute("class", "stamp" + (pop ? " pop" : "")); s.setAttribute("aria-hidden", "true");
  const id = "ring" + Math.random().toString(36).slice(2, 8);
  const word = STAMP_WORD[level] || "VERIFIED";
  s.innerHTML = `<defs><path id="${id}" d="M50 50m-37 0a37 37 0 1 1 74 0a37 37 0 1 1-74 0"/></defs>
    <circle cx="50" cy="50" r="47" fill="currentColor" fill-opacity=".05" stroke="currentColor" stroke-width="1.6"/>
    <circle cx="50" cy="50" r="29.5" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="1.5 2.2"/>
    <text class="ring-text" font-size="7.6" letter-spacing="2.1" fill="currentColor"><textPath href="#${id}" startOffset="0">SITEPASSPORT · ${word} · SITEPASSPORT · </textPath></text>`;
  const g = document.createElementNS(NS, "text");
  const long = grade && grade.length > 1;
  g.setAttribute("x", long ? "48.5" : "50"); g.setAttribute("y", long ? "62" : "63.5"); g.setAttribute("text-anchor", "middle");
  g.setAttribute("class", "grade"); g.setAttribute("font-size", long ? "36" : "42"); g.setAttribute("fill", "currentColor");
  g.textContent = grade || "?";
  s.append(g);
  return s;
}

function issuerName(c) {
  if (!c || !c.issuer) return null;
  return c.issuer.O || c.issuer.CN || null;
}

function yymmdd(iso) {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return "<<<<<<";
  return String(d.getUTCFullYear()).slice(2) + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0");
}
export function mrz(host, cc, tlsLabel, grade, born, expires, len = 44) {
  const clean = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "<");
  const l1 = ("P<" + clean(cc || "XXX").padEnd(3, "<").slice(0, 3) + clean(host)).padEnd(len, "<").slice(0, len);
  const l2 = (clean(tlsLabel || "TLS").slice(0, 8).padEnd(9, "<") + clean(grade || "X").padEnd(3, "<") + yymmdd(born) + "<" + yymmdd(expires) + "<").padEnd(len, "<").slice(0, len);
  return l1 + "\n" + l2;
}

/**
 * Build the model shown on a passport from whatever we have so far.
 */
export function passportModel(target, quick, audit, v) {
  const srv = serverOf(quick, audit);
  const cert = audit && audit.certificate;
  const tls = v.tls;
  const dom = v.domain;
  const cc = srv && srv.countryCode;
  const look = lookalike(target.host);

  let place = srv ? [srv.city, countryName(cc, srv.country)].filter(Boolean).join(", ") : null;
  let operator = srv ? (srv.provider || srv.asName || (srv.asn ? "AS" + srv.asn : null)) : null;
  const kind = srv && srv.kind ? t("kind." + srv.kind) : null;
  const cdn = srv && srv.cdn && srv.provider !== srv.cdn ? t("pp.viaCdn", { cdn: srv.cdn }) : null;

  let born = null, bornSub = null, bornLevel = null;
  if (dom && dom.platform) { born = t("pp.platform"); bornSub = dom.name; }
  else if (dom && dom.registered) {
    born = fmtDate(dom.registered);
    bornSub = dom.ageDays !== null && dom.ageDays !== undefined ? t("age.old", { age: fmtAge(dom.ageDays) }) : null;
    if (dom.ageDays < 30) bornLevel = "bad"; else if (dom.ageDays < 365) bornLevel = "warn";
  }

  let issuer = null, issuerSub = null, expires = null, expiresSub = null, expiresLevel = null;
  if (cert) {
    issuer = issuerName(cert);
    issuerSub = cert.validation || null;
    const days = cert.daysLeft ?? Math.floor((new Date(cert.notAfter) - Date.now()) / 86400000);
    expires = fmtDate(cert.notAfter);
    expiresSub = days < 0 ? t("days.expired") : t("days.left", { n: days });
    expiresLevel = days < 0 ? "bad" : days < 14 ? "warn" : null;
    if (!cert.hostnameMatches || cert.selfIssued) { issuerSub = t("k.mismatch"); }
  } else if (tls && tls.status === "cloudflare") {
    issuer = "Cloudflare"; issuerSub = t("pp.notMeasured");
  }

  const tlsLabel = target.scheme === "http" ? t("tls.http") : tls ? t(v.tlsKey) : null;
  return {
    host: target.host, port: target.port, scheme: target.scheme, unicode: look && look.reason !== "idn" ? look.unicode : (look ? toUnicode(target.host) : null),
    lookalike: !!(look && look.reason !== "idn"),
    cc, place, operator, kind, cdn, born, bornSub, bornLevel, issuer, issuerSub, expires, expiresSub, expiresLevel,
    tlsLabel, tlsKey: target.scheme === "http" ? "tls.http" : v.tlsKey, grade: audit ? audit.grade : null,
    level: v.level, cert, dom, srv,
    mrz: mrz(target.host, cc, tls && tls.version ? tls.version.replace(/[\s.]/g, "") + (tls.postQuantum ? "PQ" : "") : (target.scheme === "http" ? "HTTP" : "TLS"), audit && audit.grade, dom && dom.registered, cert && cert.notAfter),
  };
}

const skel = (w) => h("span", { class: "skel", style: `width:${w}%` });

function field(label, value, sub, opts = {}) {
  return h("div", { class: "pp-field" + (opts.wide ? " wide" : "") },
    h("div", { class: "pp-label" }, label),
    h("div", { class: "pp-value" + (opts.level ? " t-" + opts.level : ""), title: [value, sub].filter((x) => typeof x === "string").join(" · ") || null },
      value === undefined ? skel(opts.skel || 70) : (value || h("span", { class: "faint" }, t("pp.unknown"))),
      sub ? h("span", { class: "sub" }, " · " + sub) : null));
}

/**
 * @param {object} m  passportModel()
 * @param {{favicon?:string, loadingQuick?:boolean, loadingAudit?:boolean, pop?:boolean, compact?:boolean}} o
 */
export function passportCard(m, o = {}) {
  const lq = o.loadingQuick, la = o.loadingAudit;
  const stampLevel = m.grade ? worse(gradeLevel(m.grade), m.level === "pending" ? "good" : m.level) : null;
  const photo = h("div", { class: "pp-photo" },
    o.favicon ? h("img", { src: o.favicon, alt: "", width: 30, height: 30 }) : icon("globe", 26),
    h("div", { class: "pp-cc" }, m.cc || "···"));
  const portSuffix = m.scheme === "https" && m.port !== 443 ? ":" + m.port : "";
  return h("section", { class: "passport lv-" + m.level, "aria-label": t("pp.title") },
    h("div", { class: "pp-top" }, h("span", {}, "Passport · ", h("b", { class: "foil" }, "SitePassport")), h("span", {}, t("pp.type") + " ", h("b", {}, "WEB"), "  " + t("pp.code") + " ", h("b", {}, m.cc || "—"))),
    h("div", { class: "pp-main" },
      photo,
      h("div", { class: "pp-id" },
        h("div", { class: "pp-label" }, t("pp.holder")),
        h("div", { class: "pp-host", title: m.host }, m.host + portSuffix),
        m.unicode && m.unicode !== m.host ? h("div", { class: "pp-uni" }, (m.lookalike ? "⚠ " : "") + m.unicode) : null,
        m.srv && m.srv.ip ? h("div", { class: "pp-ip mono" }, m.srv.ip) : null),
        h("div", { class: "pp-fields" },
          field(t("pp.nationality"), lq ? undefined : (m.place || (m.cc ? countryName(m.cc) : null)), null, { skel: 80 }),
          field(t("pp.operator"), lq ? undefined : m.operator, m.kind, { skel: 60 }),
          field(t("pp.born"), lq ? undefined : m.born, m.bornSub, { level: m.bornLevel, skel: 55 }),
          field(t("pp.connection"), lq && !m.tlsLabel ? undefined : m.tlsLabel, null, { level: m.tlsKey === "tls.http" || m.level === "bad" && /failed|legacy|rsa/.test(m.tlsKey) ? "bad" : null, skel: 50 }),
          field(t("pp.issuer"), la && !m.issuer ? undefined : m.issuer, m.issuerSub, { skel: 65 }),
          field(t("pp.expires"), la && !m.expires ? undefined : m.expires, m.expiresSub, { level: m.expiresLevel, skel: 45 }),
        )),
    m.grade ? stampSvg(m.grade, stampLevel, { pop: o.pop }) : null,
    o.compact ? null : h("div", { class: "mrz", "aria-hidden": "true" }, m.mrz));
}

export function routeLine(m, o = {}) {
  const pending = o.pending;
  const lvl = pending ? "pending" : (m.tlsKey === "tls.http" ? "bad" : m.level === "unknown" ? "unknown" : (/v13/.test(m.tlsKey) || m.tlsKey === "tls.cloudflare") ? "good" : /v12$/.test(m.tlsKey) ? "warn" : m.tlsKey ? "bad" : "unknown");
  const locked = m.tlsKey && m.tlsKey !== "tls.http" && m.tlsKey !== "tls.failed";
  return h("div", { class: "route lv-" + (lvl === "pending" ? "unknown" : lvl) },
    h("div", { class: "end" }, h("div", { class: "node" }, icon("globe", 16)), h("div", { class: "lbl" }, t("pp.you"))),
    h("div", { class: "wire " + lvl },
      h("div", { class: "over" }, icon(locked ? "lock" : "unlock", 12), m.tlsLabel || t("tls.pending")),
      h("div", { class: "line" }),
      h("div", { class: "under" }, m.srv && m.srv.ip ? m.srv.ip : "")),
    h("div", { class: "end right" },
      h("div", {}, h("div", { class: "cc" }, m.cc || "··"), h("div", { class: "lbl" }, m.srv ? (m.srv.city || m.operator || "") : t("pp.unknownPlace")))));
}

export function issueItem(f, withDetail = true) {
  const { title, detail } = findingText(f);
  return h("li", { class: "issue sev-" + f.severity, title: withDetail ? null : detail || null },
    h("span", { class: "i-ico" }, icon(SEV_ICON[f.severity] || "info", 11)),
    h("div", {}, h("div", { class: "i-title" }, title, f.severity !== "pass" ? h("span", { class: "sev-tag " + f.severity }, t("sev." + f.severity)) : null),
      withDetail && detail ? h("div", { class: "i-detail" }, detail) : null));
}

export function faviconUrl(pageUrl, size = 32) {
  return chrome.runtime.getURL("/_favicon/?pageUrl=" + encodeURIComponent(pageUrl) + "&size=" + size);
}

// "Changed since your last visit" notice. `c` is a snapshot change: { at, items: [...] }.
export function changeNotice(c, { onDismiss } = {}) {
  return h("div", { class: "change-notice lv-warn", role: "status" },
    h("div", { class: "cn-ico" }, icon("history", 15)),
    h("div", { class: "cn-body" },
      h("div", { class: "cn-label" }, t("chg.title"), h("span", { class: "cn-when" }, " · " + fmtAgo(c.at))),
      h("ul", { class: "cn-items" }, c.items.map((i) => h("li", {}, changeText(i)))),
      h("div", { class: "cn-why" }, t("chg.why"))),
    onDismiss ? h("button", { class: "btn ghost sm icon-only cn-x", type: "button", title: t("chg.dismiss"), "aria-label": t("chg.dismiss"), onclick: onDismiss }, icon("x", 14)) : null);
}

// Star toggle for the watchlist. With `label`, a small labelled button; otherwise icon-only.
export function syncWatchButton(btn, on, { label = false } = {}) {
  btn.setAttribute("aria-pressed", on ? "true" : "false");
  btn.title = on ? t("watch.on.hint") : t("watch.add.hint");
  btn.setAttribute("aria-label", btn.title);
  btn.replaceChildren(icon("star", label ? 14 : 16), label ? (on ? t("watch.on") : t("watch.add")) : "");
  return btn;
}
