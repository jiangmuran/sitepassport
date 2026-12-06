// Runtime i18n with a user-selectable language (chrome.i18n can't switch at runtime).
import en from "./locales/en.js";
import zh_CN from "./locales/zh_CN.js";

const DICTS = { en, zh_CN };
let lang = "en";

export function resolveLang(pref) {
  if (pref && DICTS[pref]) return pref;
  const ui = (chrome.i18n && chrome.i18n.getUILanguage ? chrome.i18n.getUILanguage() : navigator.language || "en").replace("-", "_");
  if (/^zh/i.test(ui)) return "zh_CN";
  return "en";
}
export function setLang(pref) {
  lang = resolveLang(pref);
  if (typeof document !== "undefined") document.documentElement.lang = lang.replace("_", "-");
  return lang;
}
export const getLang = () => lang;
export const locale = () => lang.replace("_", "-");

function fmtParam(v) {
  if (Array.isArray(v)) return v.join(lang === "zh_CN" ? "、" : ", ");
  if (v === null || v === undefined) return "";
  return String(v);
}
export function t(key, params) {
  const s = DICTS[lang][key] ?? en[key] ?? key;
  return params ? s.replace(/\{(\w+)\}/g, (_, k) => fmtParam(params[k])) : s;
}
export const has = (key) => key in DICTS[lang] || key in en;

// Fill [data-i18n], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria] inside root.
export function applyI18n(root = document) {
  for (const el of root.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll("[data-i18n-placeholder]")) el.placeholder = t(el.dataset.i18nPlaceholder);
  for (const el of root.querySelectorAll("[data-i18n-title]")) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll("[data-i18n-aria]")) el.setAttribute("aria-label", t(el.dataset.i18nAria));
}

// Finding → { title, detail } in the current language. Unknown ids fall back to the id itself.
export function findingText(f) {
  const p = { ...(f.params || {}) };
  if (p.notAfter) p.notAfter = fmtDate(p.notAfter);
  const title = t("f." + f.id, p);
  const dk = "f." + f.id + ".d";
  const detail = has(dk) ? t(dk, p) : "";
  return { title, detail: detail.trim() };
}

export function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return String(iso);
  return d.toLocaleDateString(locale(), { year: "numeric", month: "short", day: "numeric" });
}
export function fmtDateTime(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });
}
export function fmtAge(days) {
  if (days === null || days === undefined) return "";
  if (days >= 365) return t("age.years", { n: Math.floor(days / 365) });
  if (days >= 60) return t("age.months", { n: Math.floor(days / 30) });
  return t("age.days", { n: days });
}
export function fmtDuration(ms) {
  return ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(1) + " s";
}
export function countryName(cc, fallback) {
  if (!cc) return fallback || "";
  try { return new Intl.DisplayNames([locale()], { type: "region" }).of(cc) || fallback || cc; } catch { return fallback || cc; }
}

export function fmtAgo(ts, now = Date.now()) {
  if (!ts) return "";
  const s = Math.round((ts - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  const a = Math.abs(s);
  if (a < 60) return rtf.format(0, "second");
  if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
  return rtf.format(Math.round(s / 86400), "day");
}

// One line for a passport change (see snapshot.js), e.g. "Certificate issuer: Let's Encrypt → Unknown CA".
export function changeText(c) {
  const v = (x) => (x === null || x === undefined || x === "" ? t("pp.unknown") : String(x));
  const net = (asn, name) => (name ? `${name} (AS${asn})` : "AS" + asn);
  if (c.field === "country") return t("chg.country", { from: countryName(c.from), to: countryName(c.to) });
  if (c.field === "asn") return t("chg.asn", { from: net(c.from, c.fromNet), to: net(c.to, c.toNet) });
  if (c.field === "cert") return t("chg.cert", { date: fmtDate(c.to) || v(null) });
  return t("chg." + c.field, { from: v(c.from), to: v(c.to) });
}
