import { HISTORY_MAX } from "./config.js";

export async function addHistory(r) {
  if (!r || !r.host || !r.grade) return;
  const { history = [] } = await chrome.storage.local.get("history");
  const item = { host: r.host, port: r.port, grade: r.grade, score: r.score, cc: pickCountry(r), at: Date.now() };
  const next = [item, ...history.filter((x) => !(x.host === r.host && x.port === r.port))].slice(0, HISTORY_MAX);
  const { checks = 0 } = await chrome.storage.local.get("checks");
  await chrome.storage.local.set({ history: next, checks: checks + 1 });
}

// A one-time, dismissible "star us on GitHub" card, only for people who clearly use the extension.
export const STAR_AFTER = 15;
export async function shouldAskStar() {
  const { checks = 0, starAsked = false } = await chrome.storage.local.get(["checks", "starAsked"]);
  return !starAsked && checks >= STAR_AFTER;
}
export const dismissStar = () => chrome.storage.local.set({ starAsked: true });
export async function getHistory() { return (await chrome.storage.local.get("history")).history || []; }
export const clearHistory = () => chrome.storage.local.remove("history");

function pickCountry(r) {
  const x = r.server && (r.server.browser || r.server.resolved);
  return (x && ((x.geo && x.geo.countryCode) || x.registryCountry)) || null;
}
