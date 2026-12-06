// Tiny DOM builder. All external data goes in via textContent, never innerHTML.
export function h(tag, attrs, ...children) {
  const el = tag.includes(":") ? document.createElementNS("http://www.w3.org/2000/svg", tag.split(":")[1]) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.setAttribute("class", v);
    else if (k === "href") { if (/^https:\/\//.test(v) || /^(\.{0,2}\/)?[\w./-]+\.html([?#].*)?$/.test(v) || v.startsWith("#")) el.setAttribute("href", v); }
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === "") continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function applyTheme(theme) {
  const t = theme === "light" || theme === "dark" ? theme : null;
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
}

// Inline SVG icons (stroke style, 20px grid).
const ICONS = {
  check: "M5 10.5l3.2 3.2L15 6.5",
  x: "M6 6l8 8M14 6l-8 8",
  alert: "M10 6.5v4.2M10 13.6v.1M8.6 3.2L2.4 14.4A1.6 1.6 0 003.8 16.8h12.4a1.6 1.6 0 001.4-2.4L11.4 3.2a1.6 1.6 0 00-2.8 0z",
  info: "M10 9v5M10 6.2v.1M10 17.5a7.5 7.5 0 100-15 7.5 7.5 0 000 15z",
  refresh: "M16 10a6 6 0 11-1.8-4.3M16 3.5v3.2h-3.2",
  gear: "M10 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM16.2 11.6l1.3 1-1.6 2.8-1.6-.6a6 6 0 01-1.5.9l-.3 1.7H9.3L9 15.7a6 6 0 01-1.5-.9l-1.6.6-1.6-2.8 1.3-1a6 6 0 010-1.7l-1.3-1 1.6-2.8 1.6.6A6 6 0 019 5.8l.3-1.7h3.2l.3 1.7a6 6 0 011.5.9l1.6-.6 1.6 2.8-1.3 1a6 6 0 010 1.7z",
  arrow: "M4 10h12M11 5l5 5-5 5",
  external: "M8 4H4.5A.5.5 0 004 4.5v11a.5.5 0 00.5.5h11a.5.5 0 00.5-.5V12M11 4h5v5M16 4l-7 7",
  copy: "M7 7V4.5a.5.5 0 01.5-.5h8a.5.5 0 01.5.5v8a.5.5 0 01-.5.5H13M4.5 7h8a.5.5 0 01.5.5v8a.5.5 0 01-.5.5h-8a.5.5 0 01-.5-.5v-8a.5.5 0 01.5-.5z",
  download: "M10 3.5v9M6 9l4 4 4-4M4 16.5h12",
  share: "M14.5 7a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4zM5.5 12.2a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4zM14.5 17.4a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4zM7.4 11.1l5.2 3M12.6 6l-5.2 3",
  lock: "M6 9V6.5a4 4 0 018 0V9M5 9h10a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6a1 1 0 011-1z",
  unlock: "M6 9V6.5a4 4 0 017.7-1.5M5 9h10a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6a1 1 0 011-1z",
  search: "M9 15a6 6 0 100-12 6 6 0 000 12zM17 17l-3.8-3.8",
  globe: "M10 17.5a7.5 7.5 0 100-15 7.5 7.5 0 000 15zM2.5 10h15M10 2.5c2 2 3 4.6 3 7.5s-1 5.5-3 7.5c-2-2-3-4.6-3-7.5s1-5.5 3-7.5z",
  clock: "M10 17.5a7.5 7.5 0 100-15 7.5 7.5 0 000 15zM10 6v4l2.6 1.6",
  server: "M3.5 4h13v5h-13zM3.5 11h13v5h-13zM6 6.5h.1M6 13.5h.1",
  id: "M3 4.5h14v11H3zM6 8.5h3M6 11.5h5M13 8h1.5v4H13z",
  shield: "M10 2.5l6 2.3v4.6c0 4-2.6 6.8-6 8.1-3.4-1.3-6-4.1-6-8.1V4.8z",
  mail: "M3 5h14v10H3zM3 5l7 6 7-6",
  history: "M3.5 10a6.5 6.5 0 102-4.7M3.5 3v3.3h3.3M10 6.5V10l2.5 1.5",
  trash: "M4 6h12M8 6V4h4v2M5.5 6l.8 10h7.4l.8-10",
  star: "M10 2.9l2.2 4.5 4.9.7-3.55 3.47.84 4.9L10 14.15l-4.39 2.32.84-4.9L2.9 8.1l4.9-.7z",
  eye: "M2.5 10s2.7-5 7.5-5 7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5zM10 12.2a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4z",
};
export function icon(name, size = 16, extra = "") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 20 20"); svg.setAttribute("width", size); svg.setAttribute("height", size);
  svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round"); svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", ("icon " + extra).trim());
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", ICONS[name] || ICONS.info);
  svg.append(p);
  return svg;
}
