// Popup: the site's passport at a glance. Quick data paints instantly; the full audit fills in.
import { h, $, icon, applyTheme } from "../shared/dom.js";
import { getSettings, isExcluded } from "../shared/settings.js";
import { setLang, t, applyI18n } from "../shared/i18n.js";
import { parseTarget, auditTarget, checkable } from "../shared/target.js";
import { verdict } from "../shared/verdict.js";
import { verdictBanner, passportModel, passportCard, routeLine, issueItem, faviconUrl, changeNotice, syncWatchButton } from "../shared/ui.js";

const app = $("#app");
const SEV = ["critical", "high", "medium", "low"];
let tab, target, settings;
let info = {}, lastArgs = null, lastAudit = null; // info: { change, watched } from the background
const send = (msg) => chrome.runtime.sendMessage(msg);
const reportUrl = (extra = "") => chrome.runtime.getURL("src/report/report.html") + extra;

function openTab(url) { chrome.tabs.create({ url, index: tab ? tab.index + 1 : undefined, openerTabId: tab ? tab.id : undefined }); window.close(); }

function empty(ico, title, body, btnText, onClick, tip) {
  app.replaceChildren(h("div", { class: "empty" },
    h("div", { style: "color:var(--brand)" }, icon(ico, 30)),
    h("h2", {}, title), h("p", {}, body),
    btnText ? h("button", { class: "btn brand", type: "button", onclick: onClick }, btnText) : null,
    tip ? h("p", { class: "hint tip" }, tip) : null));
}

// ── "changed since your last visit" + watchlist ──
async function refreshInfo() {
  info = (await send({ type: "siteInfo", url: tab.url })) || {};
  syncWatchButton($("#watch"), !!info.watched);
}
async function dismissChange() {
  await send({ type: "dismissChange", url: tab.url });
  info.change = null;
  if (lastArgs) render(lastArgs);
}
async function toggleWatch() {
  const btn = $("#watch");
  btn.disabled = true;
  const r = await send({ type: "watch", url: tab.url, on: !info.watched, audit: lastAudit });
  btn.disabled = false;
  if (r && !r.error) info.watched = !!r.watched;
  syncWatchButton(btn, !!info.watched);
}

function issuesCard(audit, auditError) {
  if (auditError) return h("div", { class: "card" }, h("div", { class: "err" }, icon("alert", 16), t("popup.error", { msg: t("err." + auditError.code) })));
  if (!audit) return h("div", { class: "card" }, h("div", { class: "card-title" }, t("popup.auditing")),
    h("ul", { class: "issues" }, [72, 58, 64].map((w) => h("li", { class: "issue sev-info" }, h("span", { class: "i-ico" }), h("span", { class: "skel", style: `width:${w}%;margin-top:4px` })))));
  const list = audit.findings.filter((f) => SEV.includes(f.severity)).sort((a, b) => SEV.indexOf(a.severity) - SEV.indexOf(b.severity));
  if (!list.length) return h("div", { class: "card" }, h("div", { class: "clear" }, icon("check", 16), t("popup.noIssues")));
  const serious = list.filter((f) => f.severity !== "low");
  const top = (serious.length ? serious : list).slice(0, 3);
  return h("div", { class: "card" },
    h("div", { class: "card-title" }, t("popup.topIssues")),
    h("ul", { class: "issues" }, top.map((f) => issueItem(f, false))),
    list.length > top.length ? h("div", { class: "more" }, t("popup.more", { n: list.length - top.length })) : null);
}

function render(args) {
  lastArgs = { ...args, pop: false };
  const { quick, audit, quickError, auditError, loadingQuick, loadingAudit, pop } = args;
  if (audit) lastAudit = audit;
  const v = verdict(target, quick, audit);
  let level = v.level;
  if (loadingQuick && !quick) level = "pending";
  else if (!audit && loadingAudit && level === "unknown") level = "pending";
  const err = quickError && auditError ? auditError : null;
  const m = passportModel(target, quick, audit, { ...v, level });
  const sub = err ? t("err." + err.code) : (level === "pending" ? "" : undefined);
  app.replaceChildren(
    verdictBanner(err ? "unknown" : level, v.reasons, sub !== undefined ? { sub } : {}),
    info.change ? changeNotice(info.change, { onDismiss: dismissChange }) : "",
    passportCard(m, { favicon: faviconUrl(tab.url, 32), loadingQuick: loadingQuick && !quick, loadingAudit: loadingAudit && !audit, pop }),
    h("div", { class: "route-card" }, routeLine(m, { pending: loadingQuick && !quick })),
    issuesCard(audit, !audit && !loadingAudit ? auditError : null),
    h("div", { class: "foot" },
      h("button", { class: "btn primary", type: "button", onclick: openFull }, t("popup.fullReport"), icon("arrow", 15)),
      h("button", { class: "btn", type: "button", onclick: () => load(true) }, icon("refresh", 15), t("popup.recheck"))));
}

async function openFull() {
  const st = await send({ type: "state", url: tab.url, tabId: tab.id });
  openTab(reportUrl("?url=" + encodeURIComponent(tab.url) + (st && st.ip ? "&ip=" + encodeURIComponent(st.ip) : "")));
}

async function load(fresh) {
  const st = (await send({ type: "state", url: tab.url, tabId: tab.id })) || {};
  let quick = fresh ? null : st.quick, audit = fresh ? null : st.audit;
  await refreshInfo();
  if (audit) return render({ quick, audit });
  render({ quick, audit: null, loadingQuick: !quick, loadingAudit: true });
  const qp = quick ? Promise.resolve(quick) : send({ type: "quick", url: tab.url, tabId: tab.id, fresh });
  const ap = send({ type: "audit", url: tab.url, tabId: tab.id, fresh });
  let q = await qp, a = null, qe = null, ae = null;
  if (!q || q.error) { qe = (q && q.error) || { code: "network" }; q = null; }
  await refreshInfo(); // a fresh result may have revealed a change
  render({ quick: q, audit: null, quickError: qe, loadingAudit: true });
  a = await ap;
  if (!a || a.error) { ae = (a && a.error) || { code: "network" }; a = null; }
  await refreshInfo();
  render({ quick: q, audit: a, quickError: qe, auditError: ae, pop: !!a });
}

(async () => {
  settings = await getSettings();
  setLang(settings.language);
  applyTheme(settings.theme);
  applyI18n();
  $("#opts").append(icon("gear", 16));
  $("#opts").addEventListener("click", () => { chrome.runtime.openOptionsPage(); window.close(); });
  $("#brand").addEventListener("click", (e) => { e.preventDefault(); openTab(reportUrl()); });

  const forced = new URLSearchParams(location.search).get("tabId"); // for screenshots / debugging in a normal tab
  [tab] = forced ? [await chrome.tabs.get(Number(forced))] : await chrome.tabs.query({ active: true, currentWindow: true });
  const page = tab && parseTarget(tab.url || "");
  target = page && { ...auditTarget(tab.url), scheme: page.scheme };
  if (!page) return empty("search", t("popup.notWeb.title"), t("popup.notWeb.body"), t("popup.notWeb.btn"), () => openTab(reportUrl()), t("tip.omnibox"));
  if (!checkable(target)) return empty("lock", t("popup.private.title"), t("popup.private.body"));
  if (isExcluded(settings, target.host)) return empty("shield", t("popup.excluded.title"), t("popup.excluded.body"), t("popup.excluded.btn"), () => { chrome.runtime.openOptionsPage(); window.close(); });
  if (!settings.configured) return empty("server", t("v.unknown"), t("err.not_configured"), t("popup.openSettings"), () => { chrome.runtime.openOptionsPage(); window.close(); });
  $("#watch").hidden = false;
  $("#watch").addEventListener("click", toggleWatch);
  load(false);
})();
