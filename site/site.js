import { icon } from "./assets/shared/dom.js";

const root = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// Copy is authored in index.html only; "*word*" becomes <em>, and a literal <br> is kept.
const rich = (s) => esc(s).replace(/&lt;br&gt;/g, "<br>").replace(/\*(.+?)\*/g, "<em>$1</em>");

let lang = root.dataset.lang === "zh" ? "zh" : "en";
const L = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v[lang] ?? v.en : v);

/* ───────── Example sites for the hero passport ───────── */
const SITES = [
  {
    host: "github.com", ip: "20.169.109.160", cc: "US", level: "good", grade: "A", word: "VERIFIED", badge: "1.3", tls: "TLS13", born: "071009", exp: "270127",
    v: { en: ["Looks safe", "Modern encrypted connection to an established domain."], zh: ["看起来安全", "现代加密连接，域名历史悠久。"] },
    loc: { en: ["Phoenix, United States"], zh: ["美国 · 凤凰城"] },
    op: { en: ["Microsoft Azure", "Cloud"], zh: ["Microsoft Azure", "云服务器"] },
    bornT: { en: ["Oct 9, 2007", "19 yr old"], zh: ["2007年10月9日", "19 年"] },
    conn: { en: ["TLS 1.3"], zh: ["TLS 1.3"] },
    issuer: { en: ["Sectigo Limited", "DV"], zh: ["Sectigo Limited", "DV"] },
    expT: { en: ["Jan 27, 2027", "in 52 days"], zh: ["2027年1月27日", "52 天后"] },
  },
  {
    host: "paypal.com.secure-verify.top", ip: "203.0.113.42", cc: "SG", level: "bad", grade: "F", word: "DENIED", badge: "FAKE", fake: true, tls: "TLS12", born: "261203", exp: "270303",
    v: { en: ["Not safe", "“PayPal” is in the address, but this isn't PayPal."], zh: ["不安全", "网址里出现了 PayPal，但这不是 PayPal 的网站"] },
    loc: { en: ["Singapore"], zh: ["新加坡"] },
    op: { en: ["Shared hosting", "Data center"], zh: ["共享主机", "机房"] },
    bornT: { en: ["Dec 3, 2026", "3 days old"], zh: ["2026年12月3日", "3 天"], cls: "bad" },
    conn: { en: ["TLS 1.2"], zh: ["TLS 1.2"] },
    issuer: { en: ["Let's Encrypt", "DV"], zh: ["Let's Encrypt", "DV"] },
    expT: { en: ["Mar 3, 2027", "in 87 days"], zh: ["2027年3月3日", "87 天后"] },
  },
  {
    host: "tls-v1-2.badssl.com", ip: "104.154.89.105", cc: "US", level: "warn", grade: "B", word: "CAUTION", badge: "1.2", tls: "TLS12", born: "150407", exp: "270116",
    v: { en: ["Be careful", "Doesn't support TLS 1.3."], zh: ["需要留意", "不支持 TLS 1.3。"] },
    loc: { en: ["Council Bluffs, United States"], zh: ["美国 · 康瑟尔布拉夫斯"] },
    op: { en: ["Google Cloud", "Cloud"], zh: ["Google Cloud", "云服务器"] },
    bornT: { en: ["Apr 7, 2015", "11 yr old"], zh: ["2015年4月7日", "11 年"] },
    conn: { en: ["TLS 1.2"], zh: ["TLS 1.2"], cls: "warn" },
    issuer: { en: ["Let's Encrypt", "DV"], zh: ["Let's Encrypt", "DV"] },
    expT: { en: ["Jan 16, 2027", "in 41 days"], zh: ["2027年1月16日", "41 天后"] },
  },
];
const HOLD = 5200; // ms each site stays on screen

let sid = 0;
function stampSvg(grade, word, cls = "") {
  const id = "sr" + ++sid, long = grade.length > 1;
  return `<svg class="stamp ${cls}" viewBox="0 0 100 100" aria-hidden="true"><defs><path id="${id}" d="M50 50m-37 0a37 37 0 1 1 74 0a37 37 0 1 1-74 0"/></defs>` +
    `<circle cx="50" cy="50" r="47" fill="currentColor" fill-opacity=".05" stroke="currentColor" stroke-width="1.6"/>` +
    `<circle cx="50" cy="50" r="29.5" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="1.5 2.2"/>` +
    `<text class="ring-text" font-size="7.6" letter-spacing="2.1" fill="currentColor"><textPath href="#${id}">SITEPASSPORT · ${word} · SITEPASSPORT · </textPath></text>` +
    `<text class="grade" x="${long ? 48.5 : 50}" y="${long ? 62 : 63.5}" text-anchor="middle" font-size="${long ? 36 : 42}" fill="currentColor">${grade}</text></svg>`;
}
function mrz(s) {
  const clean = (x) => String(x).toUpperCase().replace(/[^A-Z0-9]/g, "<");
  const l1 = ("P<" + clean(s.cc).padEnd(3, "<") + clean(s.host)).padEnd(44, "<").slice(0, 44);
  const l2 = (s.tls.padEnd(9, "<") + clean(s.grade).padEnd(3, "<") + s.born + "<" + s.exp + "<").padEnd(44, "<").slice(0, 44);
  return l1 + "\n" + l2;
}

const hp = $("#hp"), stage = $("#stage"), slot = $("#hpStampSlot"), tabs = $("#hpTabs");
let cur = 0, token = 0;

function fillFields(s, withHost) {
  const val = (o) => { const [a, b] = L(o); return esc(a) + (b ? ` <span class="sub">· ${esc(b)}</span>` : ""); };
  const map = { loc: s.loc, op: s.op, born: s.bornT, conn: s.conn, issuer: s.issuer, exp: s.expT };
  for (const el of $$(".pp-value[data-k]", hp)) {
    const o = map[el.dataset.k];
    el.innerHTML = val(o);
    el.className = "pp-value" + (o.cls ? " " + o.cls : "");
  }
  $("#hpIp").innerHTML = (s.fake ? '<span class="fake-pill">FAKE</span>' : "") + esc(s.ip);
  for (const el of $$(".hp-cc", hp)) el.textContent = s.cc;
  $("#hpRouteCC").textContent = s.cc;
  $("#hpBadge").textContent = s.badge;
  const [head, sub] = L(s.v);
  $("#hpVHead").textContent = head;
  $("#hpVSub").textContent = sub;
  $("#hpMrz").textContent = mrz(s);
  hp.setAttribute("aria-label", `${s.host}: ${head}. ${sub} ${lang === "zh" ? "评级" : "Grade"} ${s.grade}`);
  if (withHost) $("#hpHost").textContent = s.host;
}
function putStamp(s, animate) {
  for (const old of $$(".stamp", slot)) old.remove();
  slot.insertAdjacentHTML("beforeend", stampSvg(s.grade, s.word, animate ? "slam" : ""));
  if (animate) {
    const b = $(".stamp-burst", slot);
    b.classList.remove("go"); void b.offsetWidth; b.classList.add("go");
    hp.classList.remove("thump"); void hp.offsetWidth; hp.classList.add("thump");
  }
}
function setTab(i, run) {
  for (const [n, t] of $$(".hp-tab", tabs).entries()) {
    t.setAttribute("aria-selected", String(n === i));
    t.tabIndex = n === i ? 0 : -1;
    const bar = $("i", t);
    bar.classList.remove("run");
    if (n === i && run) { void bar.offsetWidth; bar.classList.add("run"); }
  }
}

async function show(i, animate = true) {
  const my = ++token;
  cur = i;
  const s = SITES[i];
  const motion = animate && !reduce.matches;
  setTab(i, false);
  if (!motion) {
    stage.dataset.level = s.level;
    fillFields(s, true);
    putStamp(s, false);
    return;
  }
  hp.classList.add("scanning");
  for (const st of $$(".stamp", slot)) { st.classList.remove("slam"); st.classList.add("lift"); }
  await wait(420); if (my !== token) return;
  stage.dataset.level = s.level;
  fillFields(s, false);
  const host = $("#hpHost");
  host.textContent = "";
  hp.classList.add("typing");
  const step = Math.max(18, Math.min(42, 620 / s.host.length));
  for (let k = 1; k <= s.host.length; k++) {
    host.textContent = s.host.slice(0, k);
    await wait(step); if (my !== token) return;
  }
  hp.classList.remove("typing");
  await wait(160); if (my !== token) return;
  hp.classList.remove("scanning");
  await wait(560); if (my !== token) return;
  putStamp(s, true);
  setTab(i, true);
}

tabs.innerHTML = SITES.map((s, i) => `<button class="hp-tab" type="button" role="tab" aria-label="${esc(s.host)}" aria-selected="${i === 0}" style="--hold:${HOLD}ms"><span class="bar"><i></i></span></button>`).join("");
tabs.addEventListener("click", (e) => { const b = e.target.closest(".hp-tab"); if (b) show($$(".hp-tab", tabs).indexOf(b)); });
tabs.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
  const n = (cur + (e.key === "ArrowRight" ? 1 : SITES.length - 1)) % SITES.length;
  show(n); $$(".hp-tab", tabs)[n].focus();
});
// Auto-advance when the progress bar fills; the bar pauses (via CSS) while the stage is off screen.
tabs.addEventListener("animationend", (e) => { if (e.target.classList.contains("run")) show((cur + 1) % SITES.length); });

/* ───────── Language ───────── */
function splitWords(h) {
  const seg = lang === "zh" && "Segmenter" in Intl ? new Intl.Segmenter("zh", { granularity: "word" }) : null;
  let i = 0;
  const walk = (node) => {
    for (const n of [...node.childNodes]) {
      if (n.nodeType === 1) { if (n.tagName !== "BR") walk(n); continue; }
      if (n.nodeType !== 3 || !n.textContent.trim()) continue;
      const parts = seg ? [...seg.segment(n.textContent)].map((x) => x.segment) : n.textContent.split(/(\s+)/);
      const frag = document.createDocumentFragment();
      for (const p of parts) {
        if (!p) continue;
        if (/^\s+$/.test(p)) { frag.append(p); continue; }
        const w = document.createElement("span");
        w.className = "w"; w.style.setProperty("--i", i++); w.textContent = p;
        frag.append(w);
      }
      n.replaceWith(frag);
    }
  };
  walk(h);
}

function apply() {
  root.lang = lang === "zh" ? "zh-CN" : "en";
  root.dataset.lang = lang;
  for (const el of $$("[data-en]")) el.innerHTML = rich(el.dataset[lang] ?? el.dataset.en);
  for (const el of $$("[data-src-en]")) {
    const src = el.dataset[lang === "zh" ? "srcZh" : "srcEn"];
    if (el.getAttribute("src") !== src) el.src = src;
    if (el.dataset.altEn) el.alt = el.dataset[lang === "zh" ? "altZh" : "altEn"];
  }
  for (const b of $$("#lang button")) b.setAttribute("aria-pressed", String(b.dataset.set === lang));
  document.title = lang === "zh" ? "网站护照 SitePassport · 信任之前，先验护照" : "SitePassport · Check any website's passport before you trust it";
  splitWords($("#heroTitle"));
  fillFields(SITES[cur], !hp.classList.contains("typing"));
}

function setLang(next) {
  if (next === lang) return;
  lang = next;
  try { localStorage.setItem("sp-lang", lang); } catch {}
  const u = new URL(location.href);
  if (u.searchParams.has("lang")) { u.searchParams.set("lang", lang); history.replaceState(null, "", u); }
  // Keep the section you're reading pinned in place while the copy re-flows.
  const anchor = $$("main > section").find((s) => s.getBoundingClientRect().bottom > 80);
  const before = anchor ? anchor.getBoundingClientRect().top : 0;
  const run = () => {
    apply();
    if (anchor) { const d = anchor.getBoundingClientRect().top - before; if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: "instant" }); }
  };
  if (document.startViewTransition && !reduce.matches) document.startViewTransition(run);
  else run();
}
$("#lang").addEventListener("click", (e) => { const b = e.target.closest("button[data-set]"); if (b) setLang(b.dataset.set); });

/* ───────── Static decoration ───────── */
for (const el of $$("[data-icon]")) el.append(icon(el.dataset.icon, Number(el.dataset.size) || 22));
$(".swap-stamp").innerHTML = stampSvg("A", "VERIFIED", "s-good lv-good") + stampSvg("F", "DENIED", "s-bad lv-bad");
$(".closing-stamp").insertAdjacentHTML("beforeend", stampSvg("A+", "VERIFIED"));
const tls = $$("#term .tl");
tls.forEach((l, i) => l.style.setProperty("--i", i));

apply();
show(0, false);

/* ───────── Scroll: reveals, live regions, story, nav ───────── */
const reveal = new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) { e.target.classList.add("on"); reveal.unobserve(e.target); onReveal(e.target); }
}, { rootMargin: "0px 0px -8% 0px", threshold: 0.1 });
if (!("animationTimeline" in document.documentElement.style)) for (const el of $$(".demo-frame, .report-main")) el.classList.add("rv");
for (const el of $$(".rv, #heroTitle, #term, #closingMark")) reveal.observe(el);

function onReveal(el) {
  if (el.id === "closingMark") {
    const st = $(".closing-stamp .stamp");
    setTimeout(() => { st.classList.add("slam"); $(".closing-stamp .stamp-burst").classList.add("go"); }, reduce.matches ? 0 : 450);
  }
  const n = el.querySelector?.("[data-count]");
  if (n && !reduce.matches) countUp(n);
}
function countUp(el) {
  const to = Number(el.dataset.count), from = to >= 10 ? 10 ** (String(to).length - 1) : 0, t0 = performance.now(), dur = 1400;
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 4);
    el.textContent = Math.round(from + (to - from) * e);
    if (p < 1) requestAnimationFrame(tick);
  };
  el.textContent = from;
  requestAnimationFrame(tick);
}

// Looping animations only run while their region is on screen.
const live = new IntersectionObserver((es) => { for (const e of es) e.target.classList.toggle("live", e.isIntersecting); });
for (const el of $$(".bento, .flow, .hero-visual, .closing, .selfhost")) live.observe(el);

// Sticky story: the step crossing the middle of the viewport lights up its passport field.
const pp = $("#storyPP");
function activate(f) {
  for (const s of $$(".step")) s.classList.toggle("on", s.dataset.f === f);
  for (const h of $$(".hl", pp)) h.classList.toggle("on", h.dataset.f === f);
  pp.classList.add("dim");
  pp.classList.toggle("look", f === "look");
}
const storyIO = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) activate(e.target.dataset.f); }, { rootMargin: "-45% 0px -45% 0px" });
for (const s of $$(".step")) storyIO.observe(s);
activate("loc");

// Nav: frosted bar once you leave the top, and the current section underlined.
const nav = $("#nav");
const links = new Map($$(".nav-links a").map((a) => [a.getAttribute("href").slice(1), a]));
const navIO = new IntersectionObserver((es) => {
  for (const e of es) { const a = links.get(e.target.id); if (a) a.classList.toggle("on", e.isIntersecting); }
}, { rootMargin: "-50% 0px -50% 0px" });
for (const id of links.keys()) { const s = document.getElementById(id); if (s) navIO.observe(s); }

/* ───────── Parallax (transform only, batched per frame) ───────── */
const px = $$("[data-speed]");
let ticking = false;
function frame() {
  ticking = false;
  nav.classList.toggle("scrolled", scrollY > 8);
  if (reduce.matches) return;
  const vh = innerHeight;
  const out = px.map((el) => {
    const r = el.parentElement.getBoundingClientRect();
    if (r.bottom < -200 || r.top > vh + 200) return null;
    return (r.top + r.height / 2 - vh / 2) * -Number(el.dataset.speed);
  });
  px.forEach((el, i) => { if (out[i] !== null) el.style.translate = `0 ${out[i].toFixed(1)}px`; });
}
const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
addEventListener("scroll", onScroll, { passive: true });
addEventListener("resize", onScroll, { passive: true });
frame();
reduce.addEventListener("change", () => { if (reduce.matches) for (const el of px) el.style.translate = ""; frame(); });

// Kick off the hero sequence once fonts are in, so the first type-on doesn't reflow.
(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { if (!reduce.matches) setTimeout(() => show(0), 900); });
