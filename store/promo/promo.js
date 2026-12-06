// Sample data for store art. Rendered with the extension's real components.
import { passportCard, verdictBanner } from "../../extension/src/shared/ui.js";
import { setLang, t } from "../../extension/src/shared/i18n.js";

export const lang = new URLSearchParams(location.search).get("lang") === "zh" ? "zh_CN" : "en";
setLang(lang);
export { t };

export const goodModel = () => ({
  host: "github.com", port: 443, scheme: "https", cc: "US", place: lang === "zh_CN" ? "美国 旧金山" : "San Francisco, US",
  operator: "GitHub", kind: t("kind.cloud"), born: lang === "zh_CN" ? "2007年10月9日" : "Oct 9, 2007", bornSub: t("age.old", { age: t("age.years", { n: 19 }) }),
  tlsLabel: t("tls.v13pq"), tlsKey: "tls.v13pq", issuer: "Sectigo Limited", issuerSub: "DV", expires: lang === "zh_CN" ? "2027年3月5日" : "Mar 5, 2027", expiresSub: t("days.left", { n: 89 }),
  grade: "A+", level: "good", mrz: "P<USAGITHUB<COM<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\nTLS13PQ<<A+<<071009<270305<<<<<<<<<<<<<<<<<<",
});
export const badModel = () => ({
  host: "paypa1-secure-login.top", port: 443, scheme: "https", cc: "RU", place: lang === "zh_CN" ? "俄罗斯 莫斯科" : "Moscow, RU",
  operator: "Unknown hosting", kind: t("kind.hosting"), born: lang === "zh_CN" ? "3 天前" : "3 days ago", bornSub: null, bornLevel: "bad",
  tlsLabel: t("tls.v12"), tlsKey: "tls.v12", issuer: "Let's Encrypt", issuerSub: "DV", expires: lang === "zh_CN" ? "2027年3月1日" : "Mar 1, 2027", expiresSub: t("days.left", { n: 85 }),
  grade: "F", level: "bad", mrz: "P<RUSPAYPA1<SECURE<LOGIN<TOP<<<<<<<<<<<<<<<<\nTLS12<<<<F<<<261203<270301<<<<<<<<<<<<<<<<<<",
});

export function goodCard() { return passportCard(goodModel(), { favicon: "../../extension/assets/icons/icon32.png" }); }
export function badCard() { return passportCard(badModel(), { favicon: null }); }
export function goodBanner() { return verdictBanner("good", [{ key: "r.goodPq" }]); }
export function badBanner() { return verdictBanner("bad", [{ key: "r.newDomain", params: { days: 3 } }]); }
