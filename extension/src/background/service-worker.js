// SitePassport background: quick checks for the toolbar icon, a shared cache for popup/report,
// optional browser-IP capture, alerts and the context menu.
import { getSettings, isExcluded } from "../shared/settings.js";
import { call, errorInfo } from "../shared/api.js";
import { QUICK_TTL, AUDIT_TTL } from "../shared/config.js";
import { parseTarget, auditTarget, checkable, lookalike } from "../shared/target.js";
import { verdict } from "../shared/verdict.js";
import { addHistory } from "../shared/history.js";
import { setLang, t, resolveLang } from "../shared/i18n.js";
import { paint, reset } from "./icon.js";

const inflight = new Map();
const sget = async (k) => (await chrome.storage.session.get(k))[k];

// ── cache helpers ──
async function cached(key, ttl, fresh, fn) {
  if (!fresh) {
    const c = await sget(key);
    if (c && Date.now() - c.at < ttl) return c.res;
  }
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const res = await fn();
      await chrome.storage.session.set({ [key]: { at: Date.now(), res } });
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

async function quick(s, t, ip, fresh) {
  return cached("q:" + t.key + ":" + (ip || ""), QUICK_TTL, fresh, () =>
    call(s, "/v1/quick", { host: t.host, port: portParam(t), ip: ip || undefined, fresh: fresh ? 1 : undefined }, 20000));
}

async function audit(url, tabId, fresh, explicitIp) {
  const s = await getSettings();
  if (!s.configured) return { error: { code: "not_configured" } };
  const t = auditTarget(url);
  if (!t || !checkable(t)) return { error: { code: "invalid_host" } };
  const ip = explicitIp || (await tabIp(tabId, t.host));
  const res = await cached("a:" + t.key + ":" + (ip || ""), AUDIT_TTL, fresh, () =>
    call(s, "/v1/audit", { host: t.host, port: portParam(t), ip: ip || undefined, lang: resolveLang(s.language).replace("_", "-"), fresh: fresh ? 1 : undefined }, 90000));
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
  const t = auditTarget(url);
  if (!checkable(t) || isExcluded(s, t.host)) return reset(tabId);

  // Local signals are free: show them even when auto-check is off.
  let quickRes = null;
  if (s.autoCheck && s.configured) {
    await paint(tabId, { level: "unknown", text: "…" });
    const ip = await tabIp(tabId, t.host);
    quickRes = await quick(s, t, ip, false);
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
  for (const tab of await chrome.tabs.query({})) if (tab.id >= 0 && tab.url) check(tab.id, tab.url);
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.url || info.status === "complete") check(tabId, tab.url || "");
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
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab && tab.url) chrome.tabs.create({ url: chrome.runtime.getURL("src/report/report.html") + "?url=" + encodeURIComponent(tab.url), index: tab.index + 1 });
  chrome.notifications.clear(id);
});

// ── lifecycle ──
chrome.runtime.onInstalled.addListener(async (details) => {
  await buildMenus();
  const s = await getSettings();
  if (details.reason === "install" && !s.onboarded) chrome.tabs.create({ url: chrome.runtime.getURL("src/welcome/welcome.html") });
  checkAll();
});
chrome.runtime.onStartup.addListener(() => { buildMenus(); checkAll(); });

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
