<p align="center">
  <img src="brand/logo.png" alt="SitePassport" width="420">
</p>

<p align="center"><b>Check any website's ID before you trust it.</b><br>
TLS grade · certificate · server location · domain age · phishing red flags, in one click.</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="docs/SELF_HOSTING.md">Self-host</a> ·
  <a href="PRIVACY.md">Privacy</a> ·
  <a href="docs/API.md">API</a> ·
  <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img src="store/images/promo-marquee-1400x560.png" alt="SitePassport shows a passport for every website" width="100%">
</p>

## Why

The padlock says only that the connection is encrypted. It doesn't tell you that the site was **registered three days ago**, that the address uses **a Cyrillic “а”** to impersonate your bank, or that the server is somewhere you didn't expect.

SitePassport gives every website a **passport**:

| Passport field | What it means for you |
|---|---|
| **Server location** | Country and city of the server you actually reached |
| **Operated by** | Cloud, CDN, data center or home ISP: AWS, Cloudflare, Alibaba Cloud… |
| **Registered** | Domain age. Brand-new domains are the #1 phishing signal |
| **Connection** | TLS 1.3 / 1.2, forward secrecy, **post-quantum** key exchange |
| **Certificate issuer / expiry** | Who vouches for the site, and for how long |
| **Stamp** | An overall A+…F grade from 60+ passive checks |

## Features

- **Toolbar verdict for every site.** The icon itself turns green, amber or red, with `1.3`, `NEW`, `HTTP` or `IDN!` on the badge.
- **Phishing alerts.** You get a notification when a domain is under 30 days old or its address mixes look-alike characters (punycode homographs). Look-alike detection runs locally, with no server.
- **A full security report.** It covers TLS versions and weak ciphers, post-quantum support, the certificate chain and CT, HSTS/CSP and other headers, cookies, CAA/DNSSEC/ECH, SPF/DMARC, RDAP/WHOIS and the server's network.
- **DNS hijack check (optional).** It compares the IP your browser actually used with public DNS.
- **Share & badge.** Download a passport share card, or embed a live grade badge in your README:
  `[![SitePassport](https://<server>/v1/badge.svg?host=example.com)](https://github.com/jiangmuran/sitepassport)`
- **Right-click any link → "Check this link with SitePassport".**
- **Private by design.** Only the hostname is ever sent, never URLs, content or cookies. You can exclude sites, and private addresses are never checked.
- **Free official server, or your own.** Switch to a self-hosted Cloudflare Worker in Settings.
- **English and 简体中文**, light and dark themes, keyboard shortcut <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd>.

<p align="center">
  <img src="store/screenshots/en/1.png" width="49%"> <img src="store/screenshots/en/2.png" width="49%">
  <img src="store/screenshots/en/3.png" width="49%"> <img src="store/screenshots/en/4.png" width="49%">
</p>

## Install

- **Chrome Web Store:** coming soon.
- **From source:** download the repo, open `chrome://extensions`, turn on *Developer mode*, then click *Load unpacked* and pick the `extension/` folder.

Works in Chrome, Edge, Brave, Arc and other Chromium browsers (116+).

## How it works

```
 ┌───────────── Browser ─────────────┐            ┌────────── Cloudflare Worker ──────────┐
 │  service worker                    │  hostname  │  /v1/quick  1 TLS handshake + DNS     │
 │   ├─ toolbar icon (quick check) ───┼──────────▶ │             + IP network + domain age │
 │   ├─ local: HTTP? look-alike IDN?  │            │  /v1/audit  ~15 handshakes, X.509,    │
 │  popup / report ◀── JSON ──────────┼────────────│             headers, DNS, RDAP, score │
 └────────────────────────────────────┘            └───────────────────────────────────────┘
```

Browsers don't let extensions see TLS details, so a small server does the measuring. The server builds raw TLS ClientHellos, derives TLS 1.3 handshake keys to read the certificate, parses X.509 itself, and queries DNS over HTTPS, all in a dependency-free Worker. Every check is **passive**: handshakes, single `GET` requests and DNS lookups. Details in [docs/API.md](docs/API.md).

## Self-hosting

```sh
cd server && npm install && npx wrangler deploy
npx wrangler secret put AUTH_TOKEN      # optional: make it private
```
Then go to Settings → Check server → **Self-hosted**, paste the URL and click **Test connection**. The full guide is in [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md).

## Repository layout

| path | what |
|---|---|
| [`extension/`](extension) | Manifest V3 extension. Plain ES modules, no build step, no dependencies |
| [`server/`](server) | Cloudflare Worker: TLS engine, X.509, DNS, HTTP, domain, scoring |
| [`docs/`](docs) | API contract, self-hosting, design system |
| [`brand/`](brand), [`store/`](store) | Logo, icons, store listing copy and art (rendered from HTML) |
| [`scripts/`](scripts) | packaging, asset rendering, end-to-end screenshots |

```sh
npm test                 # extension + server unit tests
npm run package          # dist/sitepassport-<version>.zip for the Web Store
```

## Limits

- **Cloudflare-hosted sites:** Workers can't open TLS connections into Cloudflare's own network. These sites are shown as TLS 1.3 (Cloudflare's default) and marked "not measured". Everything else is checked normally.
- **CDN sites:** you see the CDN edge's location, not the origin server's.
- **City-level geolocation** is approximate, especially for cloud and CDN IPs.

## Contributing

Issues and PRs welcome, especially translations and new checks. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). SitePassport started as *TLS 1.3 Warn*.
