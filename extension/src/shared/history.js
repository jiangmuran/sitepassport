import { HISTORY_MAX } from "./config.js";

export async function addHistory(r) {
  if (!r || !r.host || !r.grade) return;
  const { history = [] } = await chrome.storage.local.get("history");
  const item = { host: r.host, port: r.port, grade: r.grade, score: r.score, cc: pickCountry(r), at: Date.now() };
  const next = [item, ...history.filter((x) => !(x.host === r.host && x.port === r.port))].slice(0, HISTORY_MAX);
  await chrome.storage.local.set({ history: next });
}
export async function getHistory() { return (await chrome.storage.local.get("history")).history || []; }
export const clearHistory = () => chrome.storage.local.remove("history");

function pickCountry(r) {
  const x = r.server && (r.server.browser || r.server.resolved);
  return (x && ((x.geo && x.geo.countryCode) || x.registryCountry)) || null;
}
