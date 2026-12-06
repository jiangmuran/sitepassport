import { $, $$, icon, applyTheme } from "../shared/dom.js";
import { getSettings, saveSettings } from "../shared/settings.js";
import { setLang, t, applyI18n } from "../shared/i18n.js";
import { passportCard, verdictBanner } from "../shared/ui.js";

const s = await getSettings();
setLang(s.language);
applyTheme(s.theme);
applyI18n();
document.title = t("w.title");
// "*word*" in the hero line becomes an emphasized serif italic.
$("h1").replaceChildren(...t("w.hero").split("*").map((part, i) => (i % 2 ? Object.assign(document.createElement("em"), { textContent: part }) : part)));
for (const el of $$("[data-icon]")) el.append(icon(el.dataset.icon, 20));
$("#autoCheck").checked = s.autoCheck;
$("#browserIp").checked = s.browserIp;

// A sample passport so people see what they'll get.
const sample = {
  host: "github.com", port: 443, scheme: "https", cc: "US", place: "San Francisco, " + (new Intl.DisplayNames([document.documentElement.lang], { type: "region" }).of("US")),
  operator: "GitHub", kind: t("kind.cloud"), born: "2007", bornSub: t("age.old", { age: t("age.years", { n: 19 }) }),
  tlsLabel: t("tls.v13pq"), tlsKey: "tls.v13pq", issuer: "Sectigo Limited", issuerSub: "DV", expires: "Mar 2027", expiresSub: t("days.left", { n: 92 }),
  grade: "A+", level: "good", mrz: "P<USAGITHUB<COM<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\nTLS13PQ<<A+<<071009<270305<<<<<<<<<<<<<<<<<<",
};
$("#demo").append(verdictBanner("good", [{ key: "r.goodPq" }]), passportCard(sample, { favicon: "../../assets/icons/icon32.png", pop: true }));

$("#browserIp").addEventListener("change", async (e) => {
  if (!e.target.checked) return;
  const ok = await chrome.permissions.request({ permissions: ["webRequest"], origins: ["<all_urls>"] });
  if (!ok) e.target.checked = false;
});
$("#start").addEventListener("click", async () => {
  await saveSettings({ autoCheck: $("#autoCheck").checked, browserIp: $("#browserIp").checked, onboarded: true });
  const tab = await chrome.tabs.getCurrent();
  chrome.tabs.update(tab.id, { url: chrome.runtime.getURL("src/report/report.html") + "?url=" + encodeURIComponent("https://github.com/") });
});
