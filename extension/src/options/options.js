import { $, h, applyTheme } from "../shared/dom.js";
import { getSettings, saveSettings, validServerUrl } from "../shared/settings.js";
import { setLang, t, applyI18n } from "../shared/i18n.js";
import { call } from "../shared/api.js";
import { clearHistory } from "../shared/history.js";
import { REPO_URL, PRIVACY_URL, VERSION } from "../shared/config.js";

const IP_PERMS = { permissions: ["webRequest"], origins: ["<all_urls>"] };
let s;
let saveTimer;
function flash(text = t("opt.saved")) {
  const b = $("#savebar");
  b.textContent = text; b.classList.add("show");
  clearTimeout(saveTimer); saveTimer = setTimeout(() => b.classList.remove("show"), 1400);
}
async function save(patch) { await saveSettings(patch); Object.assign(s, patch); flash(); }

function seg(el, name, options, value, onChange) {
  el.replaceChildren(...options.map(([v, label]) => h("label", {},
    h("input", { type: "radio", name, value: v, checked: v === value, onchange: () => onChange(v) }), h("span", {}, label))));
}

function syncServer() {
  const custom = s.server === "custom";
  $("#customBox").hidden = !custom;
  for (const r of document.querySelectorAll('input[name="server"]')) r.checked = r.value === s.server;
}

async function render() {
  s = await getSettings();
  setLang(s.language);
  applyTheme(s.theme);
  applyI18n();
  syncServer();
  $("#customUrl").value = s.customUrl;
  $("#token").value = s.token;
  for (const k of ["autoCheck", "browserIp", "notifyNewDomain", "notifyInsecure"]) $("#" + k).checked = !!s[k];
  $("#excluded").value = s.excluded.join("\n");
  $("#language").value = s.language;
  seg($("#badgeMode"), "badgeMode", ["tls", "country", "grade-only"].map((v) => [v, t("opt.badge." + v)]), s.badgeMode, (v) => save({ badgeMode: v }));
  seg($("#theme"), "theme", ["system", "light", "dark"].map((v) => [v, t("opt.theme." + v)]), s.theme, (v) => { applyTheme(v); save({ theme: v }); });
  $("#ver").textContent = "v" + VERSION;
  $("#srcLink").href = REPO_URL;
  $("#policyLink").href = PRIVACY_URL;
  $("#issueLink").href = REPO_URL + "/issues";
  $("#guideLink").href = REPO_URL + "/blob/main/docs/SELF_HOSTING.md";
  $("#toggle").textContent = $("#token").type === "password" ? t("opt.show") : t("opt.hide");
}

for (const r of document.querySelectorAll('input[name="server"]')) {
  r.addEventListener("change", async () => {
    s.server = r.value; syncServer();
    if (r.value === "official" || validServerUrl($("#customUrl").value.trim())) await save({ server: r.value });
  });
}
$("#customUrl").addEventListener("change", async () => {
  const u = $("#customUrl").value.trim().replace(/\/+$/, "");
  if (u && !validServerUrl(u)) { $("#testMsg").textContent = t("opt.urlInvalid"); $("#testMsg").className = "status-msg err"; return; }
  $("#testMsg").textContent = "";
  await save({ customUrl: u, server: "custom" });
});
$("#token").addEventListener("change", () => save({ token: $("#token").value.trim() }));
$("#toggle").addEventListener("click", () => {
  const i = $("#token");
  i.type = i.type === "password" ? "text" : "password";
  $("#toggle").textContent = i.type === "password" ? t("opt.show") : t("opt.hide");
});
$("#gen").addEventListener("click", async () => {
  const b = crypto.getRandomValues(new Uint8Array(32));
  const tok = btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  $("#token").value = tok; $("#token").type = "text"; $("#toggle").textContent = t("opt.hide");
  await save({ token: tok });
  try { await navigator.clipboard.writeText(tok); } catch {}
  $("#testMsg").textContent = t("opt.generated"); $("#testMsg").className = "status-msg ok";
});

$("#test").addEventListener("click", async () => {
  const msg = $("#testMsg");
  const cur = await getSettings();
  if (cur.server === "custom" && !validServerUrl(cur.customUrl)) { msg.textContent = t("opt.urlInvalid"); msg.className = "status-msg err"; return; }
  msg.textContent = t("opt.testing"); msg.className = "status-msg";
  try {
    const j = await call(cur, "/v1/health", {}, 15000);
    if (j.authorized === false) { msg.textContent = t("opt.testAuthFail"); msg.className = "status-msg err"; return; }
    msg.textContent = t("opt.testOk", { version: j.version, mode: j.mode }); msg.className = "status-msg ok";
  } catch (e) {
    msg.textContent = t("opt.testFail", { msg: t("err." + (e.code || "network")) + (e.message && e.code === "network" ? "" : "") }); msg.className = "status-msg err";
  }
});

for (const k of ["autoCheck", "notifyNewDomain", "notifyInsecure"]) $("#" + k).addEventListener("change", (e) => save({ [k]: e.target.checked }));
$("#browserIp").addEventListener("change", async (e) => {
  if (e.target.checked) {
    const ok = await chrome.permissions.request(IP_PERMS);
    if (!ok) { e.target.checked = false; flash(t("opt.permDenied")); return; }
    await save({ browserIp: true });
  } else {
    await chrome.permissions.remove(IP_PERMS).catch(() => {});
    await save({ browserIp: false });
  }
});
$("#excluded").addEventListener("change", () => {
  const list = $("#excluded").value.split(/[\s,]+/).map((x) => x.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter(Boolean);
  save({ excluded: [...new Set(list)] });
});
$("#language").addEventListener("change", async (e) => { await save({ language: e.target.value }); render(); });
$("#clearCache").addEventListener("click", async () => { await chrome.runtime.sendMessage({ type: "clearCache" }); $("#dataMsg").textContent = t("opt.cleared"); });
$("#clearHistory").addEventListener("click", async () => { await clearHistory(); $("#dataMsg").textContent = t("opt.cleared"); });

render();
