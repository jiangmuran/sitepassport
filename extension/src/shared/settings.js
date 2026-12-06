import { OFFICIAL_SERVER } from "./config.js";

export const DEFAULTS = {
  server: "official",      // "official" | "custom"
  customUrl: "",
  token: "",
  autoCheck: true,         // quick-check every HTTPS site you open (sends hostname to the server)
  browserIp: false,        // also send the IP your browser connected to (needs optional webRequest permission)
  badgeMode: "tls",        // "tls" | "country" | "grade-only"
  notifyNewDomain: true,
  notifyInsecure: false,
  notifyChanges: true,     // a site's certificate issuer / country changed (sites visited 3+ times, or watched)
  notifyWatch: true,       // watchlist alerts: expiring certificate, grade drop, unreachable
  excluded: [],            // hostnames / suffixes never sent to the server
  theme: "system",         // "system" | "light" | "dark"
  language: "auto",        // "auto" | "en" | "zh_CN"
  onboarded: false,
};

export async function getSettings() {
  const s = { ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) };
  s.customUrl = String(s.customUrl || "").trim().replace(/\/+$/, "");
  s.token = String(s.token || "").trim();
  s.endpoint = s.server === "custom" ? s.customUrl : OFFICIAL_SERVER;
  s.configured = s.server === "official" || !!s.customUrl;
  if (!Array.isArray(s.excluded)) s.excluded = [];
  return s;
}

export const saveSettings = (patch) => chrome.storage.local.set(patch);

export function isExcluded(s, host) {
  return s.excluded.some((e) => {
    e = String(e).trim().toLowerCase().replace(/^\*\./, "");
    return e && (host === e || host.endsWith("." + e));
  });
}

export function validServerUrl(u) {
  try {
    const x = new URL(u);
    if (x.protocol === "https:") return true;
    return x.protocol === "http:" && ["localhost", "127.0.0.1"].includes(x.hostname);
  } catch { return false; }
}
