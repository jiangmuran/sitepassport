# SitePassport server

The backend for the SitePassport browser extension (formerly "TLS 1.3 Warn"). It is a single Cloudflare Worker
that audits a website's TLS, certificate, HTTP security headers, DNS, e-mail and domain registration.
Every check is passive: TLS handshakes, ordinary `GET` requests and DNS lookups. Nothing is exploited and no ports are scanned.

## Endpoints

| endpoint | purpose |
|---|---|
| `GET /v1/health` | status, mode, whether your token is accepted |
| `GET /v1/quick?host=…` | one TLS handshake + server IP network/location + domain age (toolbar icon) |
| `GET /v1/audit?host=…` | full audit with findings, score and grade (3–15 s) |
| `GET /v1/badge.svg?host=…` | shields.io-style grade badge for READMEs |

The full contract (response shapes, error codes, finding ids) is in [../docs/API.md](../docs/API.md).

## Deploy

```sh
cd server
npm install
npx wrangler deploy          # or: npm run deploy
```

That's all you need for a **public** server. To make it **private**, set a token:

```sh
npx wrangler secret put AUTH_TOKEN
```

### Paste-into-dashboard option

If you don't want to use wrangler, build a single file and paste it into the Cloudflare dashboard
(Workers → Create → Edit code):

```sh
npm run bundle               # writes dist/worker.js (ES module, imports cloudflare:sockets)
```

### Local development

```sh
npm run dev                  # wrangler dev on http://localhost:8787
npx wrangler dev --var AUTH_TOKEN:testtoken --var ALLOWED_PORTS:443,1010
npm test                     # unit tests for the pure modules (node:test)
```

## Configuration

All settings are optional.

| name | kind | default | meaning |
|---|---|---|---|
| `AUTH_TOKEN` | secret | unset | If set, every endpoint except `/v1/health` needs `Authorization: Bearer <AUTH_TOKEN>` (private mode). |
| `ALLOWED_PORTS` | var | `443,8443` public / all private | Comma list of ports that may be checked. Port 25 is always blocked. |
| `GEO_PROVIDER` | var | `ip-api` | `ip-api` (free, HTTP, no key), `ipinfo` (ipinfo.io Lite: country + ASN only) or `none`. The Team Cymru ASN lookup always runs. |
| `IPINFO_TOKEN` | secret | unset | Token for `GEO_PROVIDER=ipinfo`. Without it, geolocation is off. |
| `ALLOW_PRIVATE` | var | unset | `1` allows IP literals and private `ip` values. For local development only. |
| `RL_QUICK`, `RL_AUDIT` | rate-limit bindings | unset | Per-client-IP limits (see `wrangler.toml`). Missing bindings mean no limit. |

## Public vs private mode

- **Public mode** (no `AUTH_TOKEN`): anyone can use the server. Only ports `443` and `8443` are allowed unless
  `ALLOWED_PORTS` says otherwise. Add the `RL_QUICK` / `RL_AUDIT` rate-limit bindings (examples in `wrangler.toml`)
  before announcing a public instance. Over the limit, requests get `429` with `Retry-After: 60`.
  The limit is only charged when a request misses the cache.
- **Private mode** (`AUTH_TOKEN` set): requests need the bearer token, and every port except 25 is allowed by default.
  `/v1/health` stays open and reports `authorized: true|false` for the token you sent.
  The badge endpoint also needs the token, so it can't be embedded in public pages in this mode.

## Caching

- `/v1/quick` responses: 30 min per host/port/ip. `/v1/audit`: 10 min. Badge grades: 12 h. Add `fresh=1` to skip.
- Sub-lookups are memoized: RDAP and WHOIS for 24 h per registrable domain, IP info for 6 h.
- The Workers Cache API **does nothing on `*.workers.dev`**. To get caching, route the Worker on a custom domain.

## Domain age and hosting platforms

The domain age (RDAP, with a WHOIS fallback in the full audit) is looked up for the *registrable* domain
(`www.example.co.uk` → `example.co.uk`). The server knows the common multi-label country suffixes
(`com.cn`, `co.uk`, `com.au`, `co.jp`, …).

Hosting platforms that hand out subdomains (`github.io`, `pages.dev`, `workers.dev`, `vercel.app`, `netlify.app`,
`herokuapp.com`, `appspot.com`, `blogspot.com`, `cloudfront.net`, `azurewebsites.net`, …) are treated specially.
An RDAP lookup of `github.io` would report a decades-old domain for *any* page hosted there, including a phishing page
created yesterday. So for these hosts the server skips RDAP and returns

```json
"domain": { "name": "foo.github.io", "platform": true, "suffix": "github.io", "ageDays": null }
```

and emits no `domain.*` findings. The full list is `PLATFORM_SUFFIX` in `src/domain.js`.

## Limits

- **Sites behind Cloudflare can't be probed from a Worker.** Workers may not open TCP sockets to Cloudflare's own IPs.
  For those sites `tls.status` is `"cloudflare"`, and the server assumes Cloudflare's default (TLS 1.3) without testing it.
  Local `wrangler dev` does not have this restriction, so locally such sites show `"ok"`.
- Names that resolve to private or reserved addresses are refused by the platform (`tls.status = "blocked"`).
- TLS 1.3 certificates can only be read for AES-GCM suites (WebCrypto has no ChaCha20). The probe doesn't offer ChaCha20 for TLS 1.3.
- Certificate trust is judged by whether Cloudflare's `fetch()` accepts the certificate (`cert.untrusted`); the chain itself is not validated.
- ip-api.com's free tier allows 45 requests per minute per server IP. Use `GEO_PROVIDER=ipinfo` or `none` for busy instances.

## Layout

```
src/index.js        router, CORS, auth, rate limit, response cache
src/audit.js        /v1/quick and /v1/audit orchestration
src/findings.js     rules + scoring (pure)
src/tls/            ClientHello, record parsing, TLS 1.3 key schedule, probe (sockets), scan
src/x509.js         DER certificate parser
src/dns.js          DoH checks (CAA, DNSSEC, HTTPS RR, SPF, DMARC)
src/web.js          HTTP header audit, security.txt, HSTS preload
src/net.js geo.js providers.js    IP utilities, Cymru ASN, PTR, geolocation, CDN detection
src/domain.js whois.js           registrable domain, platform suffixes, RDAP, WHOIS
src/badge.js validate.js         SVG badge, input validation
```
