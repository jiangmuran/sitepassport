// Builds dist/sitepassport-<version>.zip for the Chrome Web Store.
// Refuses to package while the official server URL is still the ".example" placeholder,
// unless --allow-placeholder is passed (for local testing only).
import { readFileSync, mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ext = resolve(root, "extension");
const manifest = JSON.parse(readFileSync(resolve(ext, "manifest.json"), "utf8"));
const config = readFileSync(resolve(ext, "src/shared/config.js"), "utf8");

if (/OFFICIAL_SERVER\s*=\s*"https:\/\/[^"]*\.example"/.test(config) && !process.argv.includes("--allow-placeholder")) {
  console.error("✗ extension/src/shared/config.js still points OFFICIAL_SERVER at the .example placeholder.\n  Deploy the server (see docs/SELF_HOSTING.md) and set the real URL first.");
  process.exit(1);
}
const out = resolve(root, "dist", `sitepassport-${manifest.version}.zip`);
mkdirSync(dirname(out), { recursive: true });
rmSync(out, { force: true });
execFileSync("zip", ["-r", "-X", "-q", out, ".", "-x", "test/*", "*.DS_Store", "*/.gitkeep"], { cwd: ext, stdio: "inherit" });
console.log("✓", out);
