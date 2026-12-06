import { icon } from "./assets/shared/dom.js";

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// Copy is authored in this file only; "*word*" becomes <em>, and a literal <br> is kept.
const rich = (s) => esc(s).replace(/&lt;br&gt;/g, "<br>").replace(/\*(.+?)\*/g, "<em>$1</em>");

function apply(lang) {
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  for (const el of document.querySelectorAll("[data-en]")) el.innerHTML = rich(el.dataset[lang] ?? el.dataset.en);
  for (const el of document.querySelectorAll("[data-src-en]")) el.src = el.dataset[lang === "zh" ? "srcZh" : "srcEn"];
  document.getElementById("lang").textContent = lang === "zh" ? "English" : "中文";
  document.title = lang === "zh" ? "网站护照 SitePassport · 信任之前，先验护照" : "SitePassport · Check any website's passport before you trust it";
}

const q = new URLSearchParams(location.search).get("lang");
let lang = q === "zh" || q === "en" ? q : localStorage.getItem("sp-lang") || (navigator.language.startsWith("zh") ? "zh" : "en");
apply(lang);
document.getElementById("lang").addEventListener("click", () => { lang = lang === "zh" ? "en" : "zh"; localStorage.setItem("sp-lang", lang); apply(lang); });
for (const el of document.querySelectorAll("[data-icon]")) el.append(icon(el.dataset.icon, 20));
