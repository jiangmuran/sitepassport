# Contributing

Thanks for helping make the web a little more legible!

## Layout

```
extension/   Chrome extension (Manifest V3, plain ES modules, no build step)
  src/background/   service worker: quick checks, toolbar icon, alerts, menus
  src/shared/       settings, API client, verdict logic, i18n, UI components
  src/popup|report|options|welcome/   pages
  test/             node:test unit tests for pure modules
server/      Cloudflare Worker (TLS engine, X.509, DNS, HTTP, domain, scoring)
docs/        API contract, self-hosting guide
brand/       logo and mark (SVG)
store/       Chrome Web Store listing copy and promo art (rendered from HTML)
scripts/     packaging, asset rendering, end-to-end screenshots
```

## Develop

```sh
cd server && npm install && npx wrangler dev --port 8788   # local server
```
1. Load `extension/` unpacked at `chrome://extensions` (Developer mode).
2. In Settings choose **Self-hosted** with `http://localhost:8788`.

```sh
npm test                      # extension + server unit tests
npm run screenshots           # drives the real extension (needs playwright-core + Chromium)
npm run assets                # re-render icons and promo images from brand/ and store/promo/
```

## Guidelines

- **Never use `innerHTML` with external data.** Use `h()` from `src/shared/dom.js`.
- **Each UI string goes in both `src/shared/locales/en.js` and `zh_CN.js`.** The test suite checks key parity.
- **New findings** need an id in `docs/API.md`, a rule in `server/src/findings.js`, a test, and strings `f.<id>` / `f.<id>.d` in both locales.
- **Keep the server passive**: handshakes, single GETs and DNS only.
- **Translations welcome:** add `src/shared/locales/<lang>.js` and `_locales/<lang>/messages.json`.
