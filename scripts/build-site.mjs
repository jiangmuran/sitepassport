// Builds the project landing page (site/) into dist/site, pulling the design tokens, fonts,
// icons and real screenshots from the extension and store folders so the site never drifts.
// Usage: node scripts/build-site.mjs   → then serve dist/site (GitHub Pages does this in CI).
import { cpSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = root + "dist/site/";
const copy = (from, to) => {
  if (!existsSync(root + from)) throw new Error("missing " + from);
  cpSync(root + from, out + to, { recursive: true });
};

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
copy("site", "");
copy("extension/src/styles", "assets/styles");
copy("extension/assets/fonts", "assets/fonts");
copy("extension/assets/icons", "assets/icons");
copy("extension/assets/guilloche.svg", "assets/guilloche.svg");
copy("extension/src/shared/dom.js", "assets/shared/dom.js");
copy("store/images", "assets/store");
// Brand mark (favicon, logo) and the animated product demos.
for (const f of ["mark.svg", "mark-small.svg", "demo-en.webp", "demo-zh.webp"]) copy("brand/" + f, "assets/brand/" + f);
// site/shots/ holds compressed WebP copies of the real screenshots (refresh with
// `python3 scripts/site-shots.py` after `npm run screenshots`).
console.log("site →", out);
