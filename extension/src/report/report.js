// Full report: big passport, score, every section, share card, README badge, history.
import { h, $, icon, applyTheme } from "../shared/dom.js";
import { getSettings } from "../shared/settings.js";
import { setLang, t, applyI18n, findingText, fmtDate, fmtDateTime, fmtAge, fmtDuration, countryName } from "../shared/i18n.js";
import { parseTarget, auditTarget, checkable } from "../shared/target.js";
import { verdict, gradeLevel } from "../shared/verdict.js";
import { verdictBanner, passportModel, passportCard, issueItem, faviconUrl, changeNotice, syncWatchButton } from "../shared/ui.js";
import { getHistory, clearHistory, shouldAskStar, dismissStar } from "../shared/history.js";
import { REPO_URL } from "../shared/config.js";
import { drawShareCard } from "./sharecard.js";

const app = $("#app");
const side = $("#side");
const params = new URLSearchParams(location.search);
let target = null, pageUrl = null, ipHint = params.get("ip") || null, settings, lastReport = null;
let info = {}; // { change, watched } for the current target, from the background

const SEV_ORDER = ["critical", "high", "medium", "low", "info"];
const CATS = ["tls", "cert", "headers", "cookies", "http", "dns", "domain", "server", "email"];
const SECTIONS = [["issues", "alert", "report.issues"], ["tls", "lock", "report.sec.tls"], ["cert", "id", "report.sec.cert"], ["server", "server", "report.sec.server"], ["domain", "clock", "report.sec.domain"], ["http", "shield", "report.sec.http"], ["dns", "mail", "report.sec.dns"], ["links", "external", "report.sec.links"]];
const CAT_SECTION = { tls: "tls", cert: "cert", headers: "http", cookies: "http", http: "http", dns: "dns", domain: "domain", server: "server", email: "dns" };

const dash = () => h("span", { class: "faint" }, "—");
const yes = (ok, a, b) => h("span", { class: ok ? "t-good" : "t-bad" }, (ok ? "✓ " : "✗ ") + (ok ? a : b));
const nm = (n) => (n ? [n.CN, n.O].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" · ") : null);

function toast(text) {
  const el = h("div", { class: "toast", role: "status" }, text);
  document.body.append(el);
  setTimeout(() => el.remove(), 1800);
}
function kv(rows) {
  const dl = h("dl", { class: "kv" });
  for (const r of rows) {
    if (!r) continue;
    const [k, v, sub] = r;
    dl.append(h("dt", {}, k), h("dd", {}, v === null || v === undefined || v === "" ? dash() : v, sub ? h("div", { class: "sub" }, sub) : null));
  }
  return dl;
}
const sect = (id, ...body) => {
  const s = SECTIONS.find((x) => x[0] === id);
  return h("section", { class: "sect", id: "s-" + id }, h("h2", {}, icon(s[1], 18), t(s[2])), ...body);
};
function copyBtn(text, label) {
  return h("button", { class: "btn sm", type: "button", onclick: async () => { await navigator.clipboard.writeText(text); toast(t("report.copied")); } }, icon("copy", 13), label || "");
}

// ── Summary column ──
function ring(score, level) {
  const r = 36, c = 2 * Math.PI * r, off = c * (1 - score / 100);
  const wrap = h("div", { class: "ring lv-" + level });
  wrap.innerHTML = `<svg width="84" height="84" viewBox="0 0 84 84"><circle cx="42" cy="42" r="${r}" fill="none" stroke="var(--line)" stroke-width="7"/><circle cx="42" cy="42" r="${r}" fill="none" stroke="var(--tone)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/></svg>`;
  wrap.append(h("div", { class: "num" }, h("div", {}, String(score), h("small", {}, "/100"))));
  return wrap;
}
function catLevel(r, cat) {
  const fs = r.findings.filter((f) => f.category === cat);
  if (!fs.length) return null;
  if (fs.some((f) => f.severity === "critical" || f.severity === "high")) return "bad";
  if (fs.some((f) => f.severity === "medium")) return "warn";
  return "good";
}
function watchBtn(r) {
  const btn = syncWatchButton(h("button", { class: "btn sm watch", type: "button" }), !!info.watched, { label: true });
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    const res = await chrome.runtime.sendMessage({ type: "watch", url: pageUrl, on: !info.watched, audit: r });
    btn.disabled = false;
    if (res && res.error) return toast(t("err." + res.error.code));
    info.watched = !!res.watched;
    syncWatchButton(btn, info.watched, { label: true });
    toast(info.watched ? t("watch.added") : t("watch.removed"));
  });
  return btn;
}
function summaryCard(r, v) {
  const issues = r.findings.filter((f) => SEV_ORDER.slice(0, 4).includes(f.severity));
  return h("div", { class: "summary" },
    verdictBanner(v.level, v.reasons),
    h("div", { class: "score-row" },
      ring(r.score, gradeLevel(r.grade)),
      h("div", {},
        h("div", { style: "font-weight:700;font-size:15px" }, t("report.score", { score: r.score })),
        h("div", { class: "meta" }, t("report.generated", { time: fmtDateTime(r.generatedAt), duration: fmtDuration(r.durationMs) })),
        h("div", { class: "meta" }, `${issues.length} ${t("report.issues").toLowerCase()} · ${r.summary ? r.summary.pass : 0} ${t("sev.pass").toLowerCase()}`))),
    h("div", {}, h("div", { class: "pp-label", style: "margin-bottom:8px" }, t("report.byCategory")),
      h("div", { class: "cats" }, CATS.map((c) => {
        const lv = catLevel(r, c);
        if (!lv) return null;
        const n = r.findings.filter((f) => f.category === c && SEV_ORDER.slice(0, 4).includes(f.severity)).length;
        return h("a", { class: "cat", href: "#s-" + CAT_SECTION[c] }, h("span", { class: "dot " + lv }), t("cat." + c), h("span", { class: "n" }, n ? String(n) : "✓"));
      }))),
    h("div", { class: "actions no-print" },
      watchBtn(r),
      h("button", { class: "btn brand sm", type: "button", onclick: () => openShare(r, v) }, icon("share", 14), t("report.share")),
      h("button", { class: "btn sm", type: "button", onclick: () => copySummary(r, v) }, icon("copy", 14), t("report.copy")),
      h("button", { class: "btn sm", type: "button", onclick: () => exportJson(r) }, icon("download", 14), t("report.export")),
      h("button", { class: "btn ghost sm", type: "button", onclick: () => run(true) }, icon("refresh", 14), t("report.recheck"))));
}

// ── Sections ──
function issuesSect(r) {
  const problems = r.findings.filter((f) => f.severity !== "pass").sort((a, b) => SEV_ORDER.indexOf(a.severity) - SEV_ORDER.indexOf(b.severity));
  const passes = r.findings.filter((f) => f.severity === "pass");
  return sect("issues",
    problems.length ? h("ul", { class: "issues" }, problems.map((f) => issueItem(f))) : h("p", { class: "t-good", style: "font-weight:600" }, t("report.noIssues")),
    passes.length ? h("details", { class: "passes" }, h("summary", {}, t("report.passed", { n: passes.length })), h("ul", { class: "issues" }, passes.map((f) => issueItem(f)))) : null);
}

function tlsSect(r) {
  const x = r.tls || {};
  if (x.status === "cloudflare") return sect("tls", kv([[t("tls.v13"), h("span", { class: "t-good" }, "TLS 1.3"), t("pp.notMeasured")], [t("k.issuer"), t("pp.cfEdge")]]), h("p", { class: "note" }, t("k.cfNote")));
  if (x.status === "blocked") return sect("tls", h("p", { class: "note" }, t("k.blockedNote")));
  if (!x.negotiated && !x.versions) return sect("tls", h("p", { class: "note warn" }, t("k.failedNote", { error: x.error || "" })));
  const n = x.negotiated || {}, v = x.versions || {};
  const vers = h("div", { class: "vers" }, ["TLS 1.3", "TLS 1.2", "TLS 1.1", "TLS 1.0"].map((k) => {
    const on = !!v[k];
    let cls, text;
    if (k === "TLS 1.3") { cls = on ? "good" : "bad"; text = on ? t("k.supported") : t("k.notSupported"); }
    else if (k === "TLS 1.2") { cls = on ? "" : (v["TLS 1.3"] ? "" : "bad"); text = on ? t("k.supported") : t("k.notSupported"); }
    else { cls = on ? "bad" : ""; text = on ? t("k.stillOn") : t("k.off"); }
    return h("div", { class: cls }, h("div", { class: "v" }, k), h("div", { class: "s " + (cls === "good" ? "t-good" : cls === "bad" ? "t-bad" : "muted") }, text));
  }));
  return sect("tls", vers, kv([
    [t("k.negotiated"), n.version, [n.cipher, n.keyExchange === "(EC)DHE" ? null : n.keyExchange].filter(Boolean).join(" · ")],
    [t("k.keyExchange"), x.postQuantum ? h("span", { class: "t-good" }, t("k.pqHybrid", { group: x.postQuantum })) : (n.group || n.keyExchange), x.postQuantum ? null : t("k.noPq")],
    [t("k.alpn"), n.alpn === "h2" ? t("k.supported") : (n.alpn || t("k.notSupported"))],
    x.tls12 ? [t("k.tls12"), h("span", { class: "mono" }, x.tls12.cipher), [x.tls12.group, x.tls12.dhBits ? `DH ${x.tls12.dhBits}` : null].filter(Boolean).join(" · ")] : null,
    [t("k.rsaKx"), x.acceptsRsaKeyExchange ? h("span", { class: "t-bad" }, t("k.accepted")) : yes(true, t("k.off"))],
    [t("k.weakCiphers"), (x.accepts3DES || x.acceptsRC4) ? h("span", { class: "t-bad" }, [x.accepts3DES, x.acceptsRC4].filter(Boolean).join(", ")) : yes(true, t("k.off"))],
    [t("k.ocsp"), x.ocspStapled ? t("k.enabled") : t("k.notEnabled")],
  ]));
}

function certSect(r) {
  const c = r.certificate;
  if (!c) return null;
  const days = c.daysLeft ?? Math.floor((new Date(c.notAfter) - Date.now()) / 86400000);
  return sect("cert", kv([
    [t("k.issuer"), nm(c.issuer), c.validation],
    [t("k.subject"), nm(c.subject), c.hostnameMatches ? null : h("span", { class: "t-bad" }, t("k.mismatch"))],
    [t("k.validity"), days < 0 ? h("span", { class: "t-bad" }, t("days.expired")) : t("days.left", { n: days }), `${fmtDate(c.notBefore)} → ${fmtDate(c.notAfter)}` + (c.issuedDaysAgo !== undefined && c.issuedDaysAgo !== null ? " · " + t("k.issuedAgo", { n: c.issuedDaysAgo }) : "")],
    [t("k.key"), `${c.key.type}${c.key.curve ? " " + c.key.curve : ""}${c.key.bits ? " · " + c.key.bits + " bit" : ""}`, c.signatureAlgorithm],
    [t("k.ct"), t("k.sctCount", { n: (c.sctEmbedded || 0) + ((r.tls && r.tls.sctViaTls) || 0) })],
    [t("k.fingerprint"), h("span", { class: "mono" }, c.sha256)],
    [t("k.spki"), h("span", { style: "display:flex;gap:8px;align-items:center" }, h("span", { class: "mono" }, c.spkiSha256), copyBtn(c.spkiSha256)), t("k.spkiHint")],
    c.wildcard ? [t("k.wildcard"), t("k.wildcardYes")] : null,
    [t("k.san"), c.san.length > 6 ? h("details", {}, h("summary", {}, t("k.sanCount", { n: c.san.length })), h("div", { class: "mono" }, c.san.join("  "))) : c.san.join(", ")],
    r.chain && r.chain.length > 1 ? [t("k.chain"), h("ol", { style: "margin:0;padding-left:18px" }, r.chain.map((x) => h("li", {}, x.error || nm(x.subject))))] : null,
  ]));
}

function ipRows(label, x) {
  if (!x) return [];
  const g = x.geo;
  const loc = g ? [g.city, g.region !== g.city ? g.region : null, countryName(g.countryCode, g.country)].filter(Boolean).join(", ") : (x.registryCountry ? countryName(x.registryCountry) : null);
  return [
    [label, h("span", { class: "mono" }, x.ip), x.ptr],
    [t("k.location"), loc, g && g.source ? g.source : null],
    [t("k.network"), [x.provider, x.kind ? t("kind." + x.kind) : null].filter(Boolean).join(" · ") || x.asName, [x.asn ? "AS" + x.asn : null, x.asName, x.prefix].filter(Boolean).join(" · ")],
  ];
}
function serverSect(r) {
  const s = r.server;
  if (!s || s.error) return null;
  const rows = [];
  if (s.browser) rows.push(...ipRows(t("k.browserIp"), s.browser));
  if (s.resolved && (!s.browser || s.resolved.ip !== s.browser.ip)) rows.push(...ipRows(t("k.resolvedIp"), s.resolved));
  if (s.cdn) rows.push([t("k.cdn"), s.cdn, t("k.cdnHint")]);
  return sect("server", kv(rows), s.sameNetwork === false ? h("p", { class: "note warn" }, t("k.mismatchNote")) : null);
}

function hostNotes(r) {
  const s = r.hostSignals;
  if (!s) return [];
  const out = [];
  if (s.brand && s.brand.where !== "subdomain") out.push(h("p", { class: "note bad" }, icon("alert", 14), " ", t("k.brandNote", { brand: s.brand.brand, official: s.brand.official })));
  if (s.platform && s.platform.kind === "dynamic") out.push(h("p", { class: "note warn" }, t("k.dynamicNote", { suffix: s.platform.suffix })));
  if (s.abusedTld) out.push(h("p", { class: "note" }, t("k.abusedTldNote", { tld: "." + s.tld })));
  return out;
}
function domainSect(r) {
  const d = r.domain;
  const notes = hostNotes(r);
  if (!d) return notes.length ? sect("domain", notes) : null;
  if (d.platform) return sect("domain", notes, h("p", { class: "note warn" }, t("k.platformNote", { name: d.name || d.domain })));
  if (d.error) return sect("domain", h("p", { class: "note" }, d.domain || ""));
  return sect("domain", kv([
    [t("k.registered"), d.registered ? fmtDate(d.registered) : null, d.ageDays !== undefined && d.ageDays !== null ? h("span", { class: d.ageDays < 30 ? "t-bad" : "" }, t("age.old", { age: fmtAge(d.ageDays) })) : null],
    [t("k.expiresOn"), d.expires ? fmtDate(d.expires) : null, d.expiresInDays !== undefined && d.expiresInDays !== null ? t("days.left", { n: d.expiresInDays }) : null],
    [t("k.registrar"), d.registrar],
    d.nameservers && d.nameservers.length ? [t("k.nameservers"), h("span", { class: "mono" }, d.nameservers.join(", "))] : null,
    d.status && d.status.length ? [t("k.status"), d.status.join(", ")] : null,
  ]), notes, h("p", { class: "note" }, t("k.source", { domain: d.domain, source: d.source })));
}

const HDRS = [["strict-transport-security", "HSTS"], ["content-security-policy", "Content-Security-Policy"], ["x-content-type-options", "X-Content-Type-Options"], ["x-frame-options", "X-Frame-Options"], ["referrer-policy", "Referrer-Policy"], ["permissions-policy", "Permissions-Policy"], ["cross-origin-opener-policy", "Cross-Origin-Opener-Policy"], ["server", "Server"], ["x-powered-by", "X-Powered-By"]];
function httpSect(r) {
  const x = r.http || {};
  if (x.error && !(x.chain || []).length) return sect("http", h("p", { class: "note" }, t("k.httpFailed", { error: x.error })));
  const hd = x.headers || {};
  const pre = r.hstsPreload ? Object.entries(r.hstsPreload).find(([, s]) => s === "preloaded") : null;
  return sect("http",
    kv([
      [t("k.httpsRedirect"), x.httpRedirect ? (x.httpRedirect.error ? h("span", { class: "faint" }, t("k.port80Silent")) : yes(x.httpRedirect.toHttps, t("k.redirects"), t("k.noRedirect"))) : null],
      x.finalUrl && x.finalUrl.replace(/\/$/, "") !== "https://" + r.host ? [t("k.finalUrl"), h("span", { class: "mono" }, x.finalUrl)] : null,
      x.leaves ? [t("k.leaves"), h("span", { class: x.leaves.https ? "t-warn" : "t-bad" }, h("span", { class: "mono" }, x.leaves.url)), x.leaves.https ? t("k.leavesCross") : t("k.leavesHttp")] : null,
      x.http3 !== undefined ? [t("k.http3"), x.http3 ? yes(true, t("k.supported")) : h("span", { class: "faint" }, t("k.notAdvertised"))] : null,
      [t("k.preload"), pre ? yes(true, t("k.preloaded", { domain: pre[0] })) : (x.hsts && x.hsts.preloadReady ? t("k.preloadReady") : t("k.notPreloaded"))],
      [t("k.securityTxt"), r.securityTxt && r.securityTxt.present ? (r.securityTxt.contact || t("k.present")) : t("k.none")],
      ...HDRS.map(([k, label]) => [label, hd[k] !== undefined ? h("span", { class: "mono" }, hd[k]) : h("span", { class: "faint" }, t("k.unset"))]),
    ]),
    x.cookies && x.cookies.length ? [h("h3", {}, t("k.cookies")), kv(x.cookies.map((c) => [h("span", { class: "mono" }, c.name), [c.secure ? "Secure" : "✗ Secure", c.httpOnly ? "HttpOnly" : "✗ HttpOnly", c.sameSite ? "SameSite=" + c.sameSite : "✗ SameSite"].join(" · ")]))] : null);
}

function dnsSect(r) {
  const d = r.dns, e = r.email;
  if (!d && !e) return r.dnsError ? sect("dns", h("p", { class: "note" }, t("k.dnsFailed", { error: r.dnsError }))) : null;
  return sect("dns", kv([
    d ? [t("k.dnssec"), yes(d.dnssec, t("k.validated"), t("k.notEnabled"))] : null,
    d ? [t("k.caa"), d.caa ? h("span", { class: "mono" }, d.caa.records.map((c) => c.raw || `${c.tag} ${c.value}`).join("; ")) : h("span", { class: "t-bad" }, t("k.caaNone")), d.caa ? t("k.caaAt", { at: d.caa.at }) : null] : null,
    d ? [t("k.httpsRr"), d.https ? [d.https.alpn && d.https.alpn.length ? "ALPN " + d.https.alpn.join(", ") : null, d.https.ech ? "ECH ✓" : null].filter(Boolean).join(" · ") || t("k.present") : t("k.none")] : null,
    d ? [t("k.ipv6"), d.aaaa && d.aaaa.length ? h("span", { class: "mono" }, d.aaaa.join(", ")) : t("k.none")] : null,
    e ? [t("k.spf"), e.spf ? h("span", { class: "mono" }, e.spf) : h("span", { class: "t-bad" }, t("k.none")), e.domain] : null,
    e ? [t("k.dmarc"), e.dmarc ? h("span", { class: "mono" }, e.dmarc) : h("span", { class: "t-bad" }, t("k.none"))] : null,
    e && e.mtaSts ? [t("k.mtaSts"), e.mtaSts.mode ? e.mtaSts.mode : h("span", { class: "t-warn" }, t("k.unreadable")), e.mtaSts.error || null] : null,
    e && e.tlsRpt ? [t("k.tlsRpt"), h("span", { class: "mono" }, e.tlsRpt)] : null,
    e && e.bimi ? [t("k.bimi"), e.bimi.logo ? h("a", { href: e.bimi.logo, target: "_blank", rel: "noopener" }, t("k.bimiLogo")) : t("k.present"), e.bimi.certificate ? t("k.bimiVmc") : null] : null,
  ]));
}

function linksSect(r) {
  const names = { ssllabs: "SSL Labs", observatory: "Mozilla Observatory", crtsh: "crt.sh", hstspreload: "hstspreload.org", internetnl: "internet.nl" };
  const badgeUrl = settings.endpoint + "/v1/badge.svg?host=" + encodeURIComponent(r.host);
  const md = `[![SitePassport](${badgeUrl})](https://github.com/jiangmuran/sitepassport)`;
  return sect("links",
    h("div", { class: "links" }, Object.entries(r.links || {}).map(([k, u]) => h("a", { href: u, target: "_blank", rel: "noopener" }, names[k] || k, icon("external", 13)))),
    settings.server === "official" || !settings.token ? [
      h("h3", {}, t("report.badge")),
      h("div", { class: "hint" }, t("report.badgeHint")),
      h("div", { class: "code-row" }, h("code", {}, md), copyBtn(md)),
    ] : null,
    h("h3", {}, t("report.raw")),
    h("details", {}, h("summary", { class: "muted", style: "cursor:pointer" }, "JSON"), h("pre", {}, JSON.stringify(r, null, 2))),
    h("p", { class: "note" }, t("report.footnote")));
}

// ── Actions ──
async function starCard() {
  if (!(await shouldAskStar())) return null;
  const close = async () => { await dismissStar(); card.remove(); };
  const card = h("aside", { class: "star-card" },
    h("span", { class: "star-ico" }, icon("star", 20)),
    h("div", {}, h("b", {}, t("star.title")), h("p", {}, t("star.body"))),
    h("div", { class: "star-actions" },
      h("a", { class: "btn brand sm", href: REPO_URL, target: "_blank", rel: "noopener", onclick: close }, icon("star", 14), t("star.cta")),
      h("button", { class: "btn ghost sm", type: "button", onclick: close }, t("star.later"))));
  return card;
}

function copySummary(r, v) {
  const m = passportModel(target, null, r, v);
  const top = r.findings.filter((f) => SEV_ORDER.slice(0, 3).includes(f.severity)).slice(0, 6).map((f) => "- " + findingText(f).title);
  const lines = [
    `**${r.host}**: ${r.grade} (${r.score}/100) · ${t("v." + v.level)}`,
    `${t("pp.connection")}: ${m.tlsLabel || "—"}`,
    `${t("pp.nationality")}: ${m.place || "—"}${m.operator ? " · " + m.operator : ""}`,
    `${t("pp.born")}: ${m.born || "—"}${m.bornSub ? " (" + m.bornSub + ")" : ""}`,
    `${t("pp.issuer")}: ${m.issuer || "—"}${m.expires ? " · " + t("pp.expires") + " " + m.expires : ""}`,
    ...(top.length ? ["", ...top] : []),
    "", "— SitePassport",
  ];
  navigator.clipboard.writeText(lines.join("\n")).then(() => toast(t("report.copied")));
}
function exportJson(r) {
  const blob = new Blob([JSON.stringify(r, null, 2)], { type: "application/json" });
  const a = h("a", { download: `sitepassport-${r.host}-${r.generatedAt.slice(0, 10)}.json` });
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function openShare(r, v) {
  const dlg = $("#shareDlg");
  const m = passportModel(target, null, r, v);
  await drawShareCard($("#shareCanvas"), m, { verdict: t("v." + v.level), labels: {
    tagline: t("share.tagline"),
    nationality: t("pp.nationality"), operator: t("pp.operator"), born: t("pp.born"), connection: t("pp.connection"), issuer: t("pp.issuer"), expires: t("pp.expires"), unknown: t("pp.unknown"), score: t("report.score", { score: r.score }),
  } });
  $("#shareDownload").onclick = () => {
    const a = h("a", { download: `sitepassport-${r.host}.png` });
    a.href = $("#shareCanvas").toDataURL("image/png");
    a.click();
  };
  dlg.showModal();
}

// ── Side column ──
async function renderSide(r) {
  const nav = r ? h("div", {}, h("h4", {}, t("report.nav.overview")), h("nav", { class: "nav" }, SECTIONS.map(([id, ic, key]) => {
    if (!document.getElementById("s-" + id)) return null;
    let count = null;
    if (id === "issues") {
      const n = r.findings.filter((f) => SEV_ORDER.slice(0, 4).includes(f.severity)).length;
      const lv = r.summary && (r.summary.critical || r.summary.high) ? "" : r.summary && r.summary.medium ? "warn" : "ok";
      count = h("span", { class: "count " + lv }, n ? String(n) : "✓");
    }
    return h("a", { href: "#s-" + id }, icon(ic, 15), t(key), count);
  }))) : null;
  const hist = await getHistory();
  const histBox = h("div", {},
    h("h4", {}, t("report.history"), hist.length ? h("button", { type: "button", onclick: async () => { await clearHistory(); renderSide(lastReport); } }, t("report.clearHistory")) : null),
    hist.length ? h("div", { class: "hist" }, hist.slice(0, 14).map((x) => h("a", { href: "report.html?url=" + encodeURIComponent("https://" + x.host + (x.port && x.port !== 443 ? ":" + x.port : "") + "/"), class: "lv-" + gradeLevel(x.grade) },
      h("span", { class: "g", style: "color:var(--fg)" }, x.grade), h("span", { class: "hn" }, x.host), h("span", { class: "cc" }, x.cc || "")))) : h("p", { class: "hint", style: "margin:0" }, t("report.historyEmpty")));
  side.replaceChildren(...[nav, histBox].filter(Boolean));
}

// ── Main flow ──
let shortcut = "";
function welcome() {
  document.title = "SitePassport";
  app.replaceChildren(h("div", { class: "welcome" },
    h("img", { src: "../../assets/icons/icon128.png", alt: "" }),
    h("h1", {}, "Site", h("em", {}, "Passport")),
    h("p", {}, t("app.tagline") + " " + t("report.empty")),
    h("div", { class: "examples" }, ["github.com", "wikipedia.org", "bank.example"].slice(0, 2).map((d) =>
      h("button", { class: "chip", type: "button", onclick: () => { $("#hostInput").value = d; $("#form").requestSubmit(); } }, d))),
    h("p", { class: "tips hint" }, t("tip.omnibox"), shortcut ? " " + t("tip.shortcut", { key: shortcut }) : "")));
  renderSide(null);
}

async function run(fresh) {
  if (!target) return welcome();
  if (!settings.configured) { app.replaceChildren(h("div", { class: "msg" }, h("p", {}, t("err.not_configured")), h("a", { class: "btn brand", href: "../options/options.html" }, t("popup.openSettings")))); return; }
  document.title = target.host + " · SitePassport";
  $("#hostInput").value = target.host + (target.port !== 443 ? ":" + target.port : "");
  const v0 = verdict(target, null, null);
  const m0 = passportModel(target, null, null, { ...v0, level: "pending" });
  app.replaceChildren(h("div", { class: "hero" },
    passportCard(m0, { favicon: faviconUrl(pageUrl, 64), loadingQuick: true, loadingAudit: true }),
    h("div", { class: "summary" }, verdictBanner("pending", [], { sub: t("report.checking", { host: target.host }) }))));
  const r = await chrome.runtime.sendMessage({ type: "audit", url: pageUrl, fresh, ip: ipHint });
  if (!r || r.error) {
    const code = (r && r.error && r.error.code) || "network";
    app.replaceChildren(h("div", { class: "msg" }, verdictBanner("unknown", [], { sub: t("popup.error", { msg: t("err." + code) }) }),
      h("p", { class: "hint" }, r && r.error && r.error.message ? r.error.message : ""),
      h("div", { class: "actions", style: "margin-top:12px" }, h("button", { class: "btn", onclick: () => run(true) }, icon("refresh", 14), t("popup.recheck")), h("a", { class: "btn ghost", href: "../options/options.html" }, t("popup.settings")))));
    return;
  }
  lastReport = r;
  info = (await chrome.runtime.sendMessage({ type: "siteInfo", url: pageUrl })) || {};
  const v = verdict(target, null, r);
  const m = passportModel(target, null, r, v);
  const notice = info.change ? changeNotice(info.change, { onDismiss: async () => {
    await chrome.runtime.sendMessage({ type: "dismissChange", url: pageUrl });
    info.change = null;
    notice.remove();
  } }) : null;
  app.replaceChildren(
    notice || "",
    h("div", { class: "hero" }, passportCard(m, { favicon: faviconUrl(pageUrl, 64), pop: true }), summaryCard(r, v)),
    issuesSect(r), tlsSect(r) || "", certSect(r) || "", serverSect(r) || "", domainSect(r) || "", httpSect(r) || "", dnsSect(r) || "", linksSect(r));
  starCard().then((c) => c && app.append(c));
  renderSide(r);
}

function setTarget(u) {
  const page = parseTarget(u);
  if (!page) return false;
  const a = auditTarget(u);
  if (!checkable(a)) return false;
  target = { ...a, scheme: page.scheme };
  pageUrl = u;
  return true;
}

(async () => {
  settings = await getSettings();
  setLang(settings.language);
  applyTheme(settings.theme);
  applyI18n();
  $("#searchIco").append(icon("search", 16));
  $("#settingsLink").append(icon("gear", 18));
  $("#shareClose").addEventListener("click", () => $("#shareDlg").close());
  $("#form").addEventListener("submit", (e) => {
    e.preventDefault();
    let val = $("#hostInput").value.trim();
    if (!val) return;
    if (!/^https?:\/\//i.test(val)) val = "https://" + val;
    if (setTarget(val)) {
      ipHint = null;
      history.replaceState(null, "", "?url=" + encodeURIComponent(pageUrl));
      run(false);
    } else toast(t("err.invalid_host"));
  });
  try { shortcut = ((await chrome.commands.getAll()).find((c) => c.name === "_execute_action") || {}).shortcut || ""; } catch {}
  if (params.get("url")) setTarget(params.get("url"));
  run(false);
  if (params.get("q")) { $("#hostInput").value = params.get("q"); toast(t("err.invalid_host")); } // from the omnibox
})();
