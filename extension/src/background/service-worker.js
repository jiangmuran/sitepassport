// SitePassport background: quick checks for the toolbar icon, a shared cache for popup/report,
// optional browser-IP capture, alerts, passport change detection, the watchlist, the omnibox
// and the context menu.
import { getSettings, isExcluded } from "../shared/settings.js";
import { call, errorInfo } from "../shared/api.js";
import { QUICK_TTL, AUDIT_TTL } from "../shared/config.js";
import { parseTarget, auditTarget, checkable, lookalike } from "../shared/target.js";
import { verdict } from "../shared/verdict.js";
import { addHistory, getHistory } from "../shared/history.js";
import { setLang, t, resolveLang, changeText, fmtDate } from "../shared/i18n.js";
import { snapshotFromQuick, snapshotFromAudit, observe, upsertLRU, shouldNotify, visibleChange } from "../shared/snapshot.js";
import { applyCheck, isDue, newEntry, WATCH_MAX } from "../shared/watch.js";
import { paint, reset } from "./icon.js";

const inflight = new Map();
const sget = async (k) => (await chrome.storage.session.get(k))[k];

// ── cache helpers ──
// fn runs only on a cache miss; `onFetched` sees that fresh network result (and only that).
async function cached(key, ttl, fresh, fn, onFetched) {
  if (!fresh) {
    const c = await sget(key);
    if (c && Date.now() - c.at < ttl) return c.res;
  }
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const res = await fn();
      await chrome.storage.session.set({ [key]: { at: Date.now(), res } });
      if (onFetched) await onFetched(res).catch(() => {});
      return res;
    } catch (e) {
      return { error: errorInfo(e) };
    }
  })();
  inflight.set(key, p);
  try { return await p; } finally { inflight.delete(key); }
}

async function tabIp(tabId, host) {
  if (tabId === undefined || tabId === null) return null;
  const v = await sget("ip:" + tabId);
  return v && v.host === host ? v.ip : null;
}

const portParam = (t) => (t.port === 443 ? undefined : t.port);

// kind: "visit" (the user opened the site) or "watch" (background recheck, see below).
async function quick(s, t, ip, fresh, kind = "visit", sink = null) {
  return cached("q:" + t.key + ":" + (ip || ""), QUICK_TTL, fresh, () =>
    call(s, "/v1/quick", { host: t.host, port: portParam(t), ip: ip || undefined, fresh: fresh ? 1 : undefined }, 20000),
  (res) => noteObservation(s, t, snapshotFromQuick(res), kind, sink));
}

async function auditRaw(s, t, ip, fresh, kind = "audit", sink = null) {
  return cached("a:" + t.key + ":" + (ip || ""), AUDIT_TTL, fresh, () =>
    call(s, "/v1/audit", { host: t.host, port: portParam(t), ip: ip || undefined, lang: resolveLang(s.language).replace("_", "-"), fresh: fresh ? 1 : undefined }, 90000),
  (res) => noteObservation(s, t, snapshotFromAudit(res), kind, sink));
}

async function audit(url, tabId, fresh, explicitIp) {
  const s = await getSettings();
  if (!s.configured) return { error: { code: "not_configured" } };
  const t = auditTarget(url);
  if (!t || !checkable(t)) return { error: { code: "invalid_host" } };
  const ip = explicitIp || (await tabIp(tabId, t.host));
  const res = await auditRaw(s, t, ip, fresh);
  if (res && !res.error) addHistory(res).catch(() => {});
  return res;
}

async function state(url, tabId) {
  const t = auditTarget(url);
  if (!t) return {};
  const ip = await tabIp(tabId, t.host);
  const q = await sget("q:" + t.key + ":" + (ip || "")) || await sget("q:" + t.key + ":");
  const a = await sget("a:" + t.key + ":" + (ip || ""));
  return {
    quick: q && Date.now() - q.at < QUICK_TTL && !q.res.error ? q.res : null,
    audit: a && Date.now() - a.at < AUDIT_TTL && !a.res.error ? a.res : null,
    ip,
  };
}

// ── passports: "changed since your last visit" ──
// All writes to chrome.storage.local "passports" / "watchlist" go through this worker, serialized.
let lockChain = Promise.resolve();
function locked(fn) {
  const p = lockChain.then(fn);
  lockChain = p.catch(() => {});
  return p;
}
const lget = async (k, d) => (await chrome.storage.local.get(k))[k] ?? d;

async function noteObservation(s, t, fields, kind, sink) {
  if (!fields) return;
  const r = await locked(async () => {
    const map = await lget("passports", {});
    const prev = map[t.key];
    // A background recheck only sees the server's DNS answer. Don't let it overwrite what the
    // user's own browser saw: keep the network fields out and compare TLS + certificate only.
    if (kind === "watch" && prev && prev.src === "browser" && fields.src === "dns") {
      for (const k of ["ip", "asn", "net", "cc", "src"]) delete fields[k];
    }
    const o = observe(prev, fields, Date.now(), kind);
    if (o.record === prev) return null;
    await chrome.storage.local.set({ passports: upsertLRU(map, t.key, o.record) });
    return { notable: o.notable, visits: o.record.visits || 0, all: o.notable.length ? o.record.change.items : [] };
  });
  if (!r || !r.notable.length) return;
  if (sink) { sink.push(...r.notable); return; } // the watchlist recheck reports it itself
  const watched = !!(await lget("watchlist", {}))[t.key];
  if (s.notifyChanges && shouldNotify(r.all, r.visits, watched)) {
    setLang(s.language);
    // One notification per site and visit: a later observation updates it instead of stacking.
    notifyOpen(t, t_("chg.n.title", { host: t.host }), r.all.map(changeText).join("\n") + "\n" + t_("chg.why"), "chg");
  }
}
const t_ = t; // `t` is shadowed by targets below

async function siteInfo(url) {
  const tg = auditTarget(url);
  if (!tg) return {};
  const [map, wl] = await Promise.all([lget("passports", {}), lget("watchlist", {})]);
  const rec = map[tg.key];
  return { change: visibleChange(rec, Date.now()), visits: rec ? rec.visits || 0 : 0, watched: !!wl[tg.key], watch: wl[tg.key] || null };
}

async function dismissChange(url) {
  const tg = auditTarget(url);
  if (!tg) return;
  await locked(async () => {
    const map = await lget("passports", {});
    if (map[tg.key] && map[tg.key].change) {
      map[tg.key] = { ...map[tg.key], change: { ...map[tg.key].change, dismissed: true } };
      await chrome.storage.local.set({ passports: map });
    }
  });
}

// Notifications that open the report for a specific site when clicked.
function notifyOpen(tg, title, message, tag) {
  chrome.notifications.create("sp:open:" + tg.key + ":" + (tag || Date.now()), { type: "basic", iconUrl: chrome.runtime.getURL("assets/icons/icon128.png"), title, message, priority: 1 });
}
const siteUrl = (host, port) => "https://" + host + (port && port !== 443 ? ":" + port : "") + "/";

// ── watchlist: watched sites are re-checked about once a day ──
const WATCH_ALARM = "sp-watch";
const ensureAlarm = async () => { if (!(await chrome.alarms.get(WATCH_ALARM))) chrome.alarms.create(WATCH_ALARM, { delayInMinutes: 1, periodInMinutes: 60 }); };

async function setWatched(url, on, seed) {
  const tg = auditTarget(url);
  if (!tg || !checkable(tg)) return { error: { code: "invalid_host" } };
  const added = await locked(async () => {
    const wl = await lget("watchlist", {});
    if (!on) { delete wl[tg.key]; await chrome.storage.local.set({ watchlist: wl }); return false; }
    if (wl[tg.key]) return false;
    if (Object.keys(wl).length >= WATCH_MAX) return null;
    const st = await sget("a:" + tg.key + ":");
    const audit = seed || (st && !st.res.error ? st.res : null);
    wl[tg.key] = newEntry(tg.host, tg.port, Date.now(), audit);
    await chrome.storage.local.set({ watchlist: wl });
    return !audit;
  });
  if (added === null) return { error: { code: "watch_full" } };
  if (added) recheck(tg.key).catch(() => {}); // nothing to show yet: check it now
  await ensureAlarm();
  return { watched: on };
}

let watchRun = null;
async function checkWatched(force = false) {
  if (watchRun) return watchRun;
  watchRun = (async () => {
    const wl = await lget("watchlist", {});
    const now = Date.now();
    for (const [key, e] of Object.entries(wl)) if (force || isDue(e, now)) await recheck(key);
  })().finally(() => { watchRun = null; });
  return watchRun;
}

async function recheck(key) {
  const s = await getSettings();
  if (!s.configured) return;
  const e0 = (await lget("watchlist", {}))[key];
  if (!e0 || isExcluded(s, e0.host)) return;
  const tg = auditTarget(siteUrl(e0.host, e0.port));
  const changes = [];
  await quick(s, tg, null, true, "watch", changes);
  const a = await auditRaw(s, tg, null, true, "watch", changes);
  const { entry, alerts } = applyCheck(e0, a && !a.error ? { audit: a, changes } : { error: (a && a.error) || { code: "network" } }, Date.now());
  await locked(async () => {
    const wl = await lget("watchlist", {});
    if (!wl[key]) return; // removed meanwhile
    wl[key] = entry;
    await chrome.storage.local.set({ watchlist: wl });
  });
  if (!s.notifyWatch) return;
  setLang(s.language);
  for (const al of alerts) {
    const p = { host: tg.host, ...al.params };
    if (al.kind === "changed") notifyOpen(tg, t_("chg.n.title", p), al.params.items.map(changeText).join("\n") + "\n" + t_("chg.why"));
    else if (al.kind === "expiring" || al.kind === "expired") notifyOpen(tg, t_("wn." + al.kind + ".title", p), t_("wn." + al.kind + ".body", { ...p, date: fmtDate(al.params.notAfter) }));
    else notifyOpen(tg, t_("wn." + al.kind + ".title", p), t_("wn." + al.kind + ".body", p));
  }
}

chrome.alarms.onAlarm.addListener((a) => { if (a.name === WATCH_ALARM) checkWatched(false); });

// ── toolbar icon ──
async function notifyOnce(key, title, message) {
  const k = "n:" + key;
  if (await sget(k)) return;
  await chrome.storage.session.set({ [k]: true });
  chrome.notifications.create("sp:" + key, { type: "basic", iconUrl: chrome.runtime.getURL("assets/icons/icon128.png"), title, message, priority: 1 });
}

async function check(tabId, url) {
  const page = parseTarget(url);
  if (!page) return reset(tabId);
  const s = await getSettings();
  setLang(s.language);
  const tg = auditTarget(url); // not `t`: that is the i18n function used below
  if (!checkable(tg) || isExcluded(s, tg.host)) return reset(tabId);

  // Local signals are free: show them even when auto-check is off.
  let quickRes = null;
  if (s.autoCheck && s.configured) {
    await paint(tabId, { level: "unknown", text: "…" });
    const ip = await tabIp(tabId, tg.host);
    quickRes = await quick(s, tg, ip, false);
  }
  // The tab may have navigated while we waited.
  let tab;
  try { tab = await chrome.tabs.get(tabId); } catch { return; }
  const now = parseTarget(tab.url || "");
  if (!now || now.key !== page.key || now.scheme !== page.scheme) return;

  const err = quickRes && quickRes.error;
  const v = verdict(page, err ? null : quickRes, null);
  let text = v.badge, level = v.level;
  if (!s.autoCheck || !s.configured) {
    // Without a server result we only know local facts.
    const local = v.reasons.some((r) => r.key === "r.http" || r.key === "r.lookalike");
    if (!local) return reset(tabId);
  } else if (err) {
    level = "unknown"; text = "!";
  }
  if (s.badgeMode === "country" && !["HTTP", "IDN!", "NEW"].includes(text)) {
    const cc = quickRes && quickRes.server && quickRes.server.countryCode;
    if (cc) text = cc;
  }
  if (s.badgeMode === "grade-only" && !["HTTP", "IDN!", "NEW"].includes(text)) text = "";
  const lines = err ? t("err." + err.code) : v.reasons.map((r) => t(r.key, r.params)).join("\n");
  await paint(tabId, { level, text, title: t("tip.badge", { host: page.host, verdict: t("v." + level) + (lines ? " — " + lines : "") }) });

  // Alerts
  const look = v.reasons.find((r) => r.key === "r.lookalike");
  const young = v.reasons.find((r) => r.key === "r.newDomain");
  if (s.notifyNewDomain && look) await notifyOnce("look:" + page.host, t("n.lookalike.title", { host: page.host }), t("n.lookalike.body", look.params));
  else if (s.notifyNewDomain && young) await notifyOnce("new:" + page.host, t("n.newDomain.title", { host: page.host }), t("n.newDomain.body", young.params));
  else if (s.notifyInsecure && level === "bad") await notifyOnce("bad:" + page.host, t("n.insecure.title", { host: page.host }), lines.split("\n")[0] || "");
}

async function checkAll() {
  for (const tab of await chrome.tabs.query({})) if (tab.id >= 0 && tab.url) check(tab.id, tab.url).catch(() => reset(tab.id));
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.url || info.status === "complete") check(tabId, tab.url || "").catch(() => reset(tabId)); // never leave "…" behind
});
chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove("ip:" + tabId));

// ── browser IP capture (optional permission) ──
function onResponse(d) {
  if (d.tabId < 0 || !d.ip) return;
  try { chrome.storage.session.set({ ["ip:" + d.tabId]: { ip: d.ip, host: new URL(d.url).hostname.replace(/^\[|\]$/g, "") } }); } catch {}
}
function wireWebRequest() {
  if (!chrome.webRequest || chrome.webRequest.onResponseStarted.hasListener(onResponse)) return;
  chrome.webRequest.onResponseStarted.addListener(onResponse, { urls: ["<all_urls>"], types: ["main_frame"] });
}
wireWebRequest(); // must run at top level so the event can wake the worker
chrome.permissions.onAdded.addListener(wireWebRequest);
chrome.permissions.onRemoved.addListener(async () => {
  const ok = await chrome.permissions.contains({ permissions: ["webRequest"], origins: ["<all_urls>"] });
  if (!ok) await chrome.storage.local.set({ browserIp: false });
});

// ── messages from popup / report / options ──
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return;
  if (msg.type === "state") { state(msg.url, msg.tabId).then(sendResponse); return true; }
  if (msg.type === "audit") { audit(msg.url, msg.tabId, !!msg.fresh, msg.ip).then(sendResponse); return true; }
  if (msg.type === "quick") {
    (async () => {
      const s = await getSettings();
      const t = auditTarget(msg.url);
      if (!t || !checkable(t)) return sendResponse({ error: { code: "invalid_host" } });
      sendResponse(await quick(s, t, await tabIp(msg.tabId, t.host), !!msg.fresh));
    })();
    return true;
  }
  if (msg.type === "siteInfo") { siteInfo(msg.url).then(sendResponse); return true; }
  if (msg.type === "dismissChange") { dismissChange(msg.url).then(() => sendResponse({ ok: true })); return true; }
  if (msg.type === "watch") { setWatched(msg.url, !!msg.on, msg.audit).then(sendResponse); return true; }
  if (msg.type === "watchCheck") {
    (msg.key ? recheck(msg.key) : checkWatched(true)).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === "forgetPassports") { locked(() => chrome.storage.local.remove("passports")).then(() => sendResponse({ ok: true })); return true; }
  if (msg.type === "clearCache") {
    (async () => {
      const all = await chrome.storage.session.get(null);
      await chrome.storage.session.remove(Object.keys(all).filter((k) => /^(q|a|n):/.test(k)));
      checkAll();
      sendResponse({ ok: true });
    })();
    return true;
  }
});

// ── context menu ──
async function buildMenus() {
  const s = await getSettings();
  setLang(s.language);
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: "sp-link", title: t("menu.checkLink"), contexts: ["link"], targetUrlPatterns: ["http://*/*", "https://*/*"] });
  chrome.contextMenus.create({ id: "sp-page", title: t("menu.checkPage"), contexts: ["page"], documentUrlPatterns: ["http://*/*", "https://*/*"] });
}
chrome.contextMenus.onClicked.addListener((info, tab) => {
  const url = info.menuItemId === "sp-link" ? info.linkUrl : info.pageUrl;
  if (!url) return;
  chrome.tabs.create({ url: chrome.runtime.getURL("src/report/report.html") + "?url=" + encodeURIComponent(url), index: tab ? tab.index + 1 : undefined, openerTabId: tab ? tab.id : undefined });
});
chrome.notifications.onClicked.addListener(async (id) => {
  const m = /^sp:open:(.+):(\d+):\w+$/.exec(id);
  if (m) {
    chrome.tabs.create({ url: chrome.runtime.getURL("src/report/report.html") + "?url=" + encodeURIComponent(siteUrl(m[1], Number(m[2]))) });
    return chrome.notifications.clear(id);
  }
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab && tab.url) chrome.tabs.create({ url: chrome.runtime.getURL("src/report/report.html") + "?url=" + encodeURIComponent(tab.url), index: tab.index + 1 });
  chrome.notifications.clear(id);
});

// ── lifecycle ──
chrome.runtime.onInstalled.addListener(async (details) => {
  await buildMenus();
  await ensureAlarm();
  const s = await getSettings();
  if (details.reason === "install" && !s.onboarded) chrome.tabs.create({ url: chrome.runtime.getURL("src/welcome/welcome.html") });
  checkAll();
});
chrome.runtime.onStartup.addListener(() => { buildMenus(); checkAll(); ensureAlarm(); checkWatched(false); });

// ── omnibox: "sp example.com" opens the full report ──
const xmlEscape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
function omniTarget(text) {
  let v = String(text || "").trim();
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) v = "https://" + v;
  const tg = parseTarget(v);
  const a = tg && auditTarget(v);
  return a && checkable(a) && a.host.includes(".") ? { url: tg.url, a } : null;
}
chrome.omnibox.onInputStarted.addListener(async () => {
  setLang((await getSettings()).language);
  chrome.omnibox.setDefaultSuggestion({ description: xmlEscape(t_("omni.default")) });
});
chrome.omnibox.onInputChanged.addListener(async (text, suggest) => {
  const q = text.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const ok = omniTarget(text);
  chrome.omnibox.setDefaultSuggestion({ description: ok ? xmlEscape(t_("omni.open", { host: "\u0000" })).replace("\u0000", "<match>" + xmlEscape(ok.a.host) + "</match>") : xmlEscape(t_("omni.default")) });
  const [hist, wl] = await Promise.all([getHistory(), lget("watchlist", {})]);
  const seen = new Set(ok ? [ok.a.host] : []);
  const out = [];
  const add = (host, port, tag) => {
    if (seen.has(host) || (q && !host.includes(q))) return;
    seen.add(host);
    const shown = host + (port && port !== 443 ? ":" + port : "");
    out.push({ content: shown, description: "<url>" + xmlEscape(shown) + "</url> <dim>" + xmlEscape(tag) + "</dim>" });
  };
  for (const e of Object.values(wl)) add(e.host, e.port, "★ " + (e.grade || t_("watch.pending")));
  for (const x of hist) add(x.host, x.port, x.grade + (x.cc ? " · " + x.cc : ""));
  suggest(out.slice(0, 6));
});
chrome.omnibox.onInputEntered.addListener((text, disposition) => {
  const ok = omniTarget(text);
  const url = chrome.runtime.getURL("src/report/report.html") + (ok ? "?url=" + encodeURIComponent(ok.url) : text.trim() ? "?q=" + encodeURIComponent(text.trim()) : "");
  if (disposition === "currentTab") chrome.tabs.update({ url });
  else chrome.tabs.create({ url, active: disposition !== "newBackgroundTab" });
});

const CACHE_SENSITIVE = ["server", "customUrl", "token", "browserIp", "excluded", "language"];
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local") return;
  const keys = Object.keys(changes);
  if (keys.includes("language")) buildMenus();
  if (keys.some((k) => CACHE_SENSITIVE.includes(k))) {
    const all = await chrome.storage.session.get(null);
    await chrome.storage.session.remove(Object.keys(all).filter((k) => /^(q|a):/.test(k)));
  }
  if (keys.some((k) => [...CACHE_SENSITIVE, "autoCheck", "badgeMode"].includes(k))) checkAll();
});
