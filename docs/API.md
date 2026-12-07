# SitePassport Server API (v1)

The extension talks to one server: the official public instance, or your own deployment (see [SELF_HOSTING.md](SELF_HOSTING.md)).
Every check is passive: TLS handshakes, ordinary `GET` requests and DNS lookups. Nothing is exploited and no ports are scanned.

## Conventions

- Base URL: e.g. `https://api.sitepassport.dev` (official) or `https://sitepassport.<you>.workers.dev`.
- All responses are JSON (`application/json; charset=utf-8`), except `/v1/badge.svg`.
- CORS: `Access-Control-Allow-Origin: *`, allowed headers `authorization, x-sitepassport-client`.
- Optional request header `X-SitePassport-Client: ext/<version>`. It is informational only.
- **Auth.** If the server has the `AUTH_TOKEN` secret, every endpoint except `/v1/health` needs
  `Authorization: Bearer <AUTH_TOKEN>`. Without `AUTH_TOKEN` the server runs in **public mode**.
- **Errors** use `{ "error": { "code": "<code>", "message": "<english text>" } }` and the HTTP status codes below:

| code | status | meaning |
|---|---|---|
| `unauthorized` | 401 | token missing or wrong |
| `rate_limited` | 429 | too many requests; `Retry-After` header (seconds) |
| `invalid_host` | 400 | not a valid hostname (IP literals are rejected unless `ALLOW_PRIVATE=1`) |
| `invalid_port` | 400 | port is not 1–65535 |
| `port_not_allowed` | 400 | port blocked by policy (25 always; public mode allows only `ALLOWED_PORTS`, default `443,8443`) |
| `not_found` | 404 | unknown path |
| `internal` | 500 | unexpected failure |

## `GET /v1/health`

```json
{ "ok": true, "name": "sitepassport-server", "version": "2.1.0", "mode": "public", "auth": false, "authorized": true,
  "ports": [443, 8443], "geo": "ip-api+geojs+ripe" }
```
- `mode`: `"public"` (no AUTH_TOKEN) or `"private"`.
- `authorized`: whether the bearer token sent with *this* request is accepted. In public mode it is always true. The settings page uses it for "Test connection".
- `ports`: allowed ports, or `null` for "all except 25".

## `GET /v1/quick?host=<host>[&port=<port>][&ip=<browser-ip>]`

A quick check used for the toolbar icon. It runs one TLS handshake, a DNS lookup, a lookup for the server IP's network and location, and an RDAP lookup for the domain's age. The RDAP result is cached for 24 h per registrable domain. Results are cached for 30 minutes per `host:port:ip`. Add `fresh=1` to skip the cache.

```json
{
  "host": "github.com", "port": 443, "version": "2.1.0", "generatedAt": "2026-12-06T10:00:00.000Z",
  "tls": {
    "status": "ok",                    // "ok" | "cloudflare" | "blocked" | "failed"
    "version": "TLS 1.3",              // when status = ok
    "cipher": "TLS_AES_128_GCM_SHA256",
    "keyExchange": "(EC)DHE",          // "(EC)DHE" (1.3) | "ECDHE" | "DHE" | "RSA"
    "group": "x25519",                 // or null
    "postQuantum": false,              // true when the negotiated group is a hybrid ML-KEM group
    "error": null, "alert": null       // when status = failed
  },
  "server": {                          // null if nothing could be resolved
    "ip": "140.82.112.3", "source": "browser",   // "browser" (ip param) | "dns"
    "asn": 36459, "asName": "GITHUB", "provider": "GitHub",
    "kind": "cloud",                   // "cdn" | "cloud" | "hosting" | "mobile" | "isp" | null
    "countryCode": "US", "country": "United States", "region": "Virginia", "city": "Ashburn"
  },
  "domain": { "name": "github.com", "registered": "2007-10-09T18:20:50Z", "ageDays": 6998 },  // or null
  "hostSignals": { "ipHost": false, "tld": "com", "abusedTld": false, "subdomainDepth": 0, "platform": null, "brand": null }
}
```
`tls.status`:
- `ok`: the handshake succeeded.
- `cloudflare`: the site is behind Cloudflare. Workers can't open TCP connections to Cloudflare's own IPs, so the server assumes Cloudflare's default (TLS 1.3) without testing it.
- `blocked`: the platform refused the connection, usually because the name resolves to a private or reserved address.
- `failed`: the handshake failed; see `error` or `alert`.

When `status` is not `ok`, `version`, `cipher`, `keyExchange` and `group` are `null` and `postQuantum` is `false`.
`group` can be `null` for TLS 1.2 (the quick probe stops at ServerHello). `postQuantum` can be `true` with a
HelloRetryRequest: the probe advertises X25519MLKEM768 without a key share, and a server that prefers it asks for it.

`hostSignals` (also in `/v1/audit`) is computed from the hostname alone, without any network request:
- `tld`: last label, or `null` for an IP. `abusedTld`: the TLD is on the server's list of TLDs with a long record of disproportionate abuse (e.g. `tk`, `top`, `xyz`, `icu`, `zip`). A weak signal on its own.
- `subdomainDepth`: labels left of the registrable domain (`a.b.example.com` → 2).
- `platform`: `{ "suffix": "github.io", "kind": "hosting" | "dynamic" }` when the host is a customer subdomain of a shared hosting platform (`hosting`) or of a dynamic-DNS / tunnel service such as `duckdns.org`, `ngrok-free.app`, `trycloudflare.com` (`dynamic`); else `null`.
- `brand`: `{ "brand": "PayPal", "official": "paypal.com", "where": "embedded" | "domain" | "subdomain" }` when the hostname names a frequently impersonated brand (banks, payment, big tech, Chinese e-commerce/banking, …) but is not on one of that brand's domains; else `null`.
  `embedded`: an official domain is spelled inside the host (`paypal.com.verify-account.xyz`); `domain`: the registrable domain (or platform customer name) contains the brand (`apple-support.net`, `paypal-login.pages.dev`); `subdomain`: only a subdomain does (`apple.stackexchange.com`).
- `ipHost`: the host is an IP literal (only possible with `ALLOW_PRIVATE=1`).

`domain` for a subdomain of a hosting platform (`github.io`, `pages.dev`, `vercel.app`, …) is
`{ "name": "foo.github.io", "platform": true, "suffix": "github.io", "ageDays": null }`. RDAP of the platform's own
domain would make any page hosted there look old, so its age is not reported.

## `GET /v1/audit?host=<host>[&port=<port>][&ip=<browser-ip>][&lang=en|zh-CN]`

Runs the full audit in 3–15 s. Results are cached for 10 minutes. `fresh=1` skips the cache. `lang` only affects geo place names.

```json
{
  "host": "github.com", "port": 443, "registrableDomain": "github.com",
  "version": "2.1.0", "generatedAt": "…", "durationMs": 4210,
  "score": 92, "grade": "A",           // grade: A+ A B C D F; any critical finding forces F
  "summary": { "critical": 0, "high": 0, "medium": 1, "low": 2, "info": 3, "pass": 9 },
  "findings": [ { "id": "headers.csp.missing", "severity": "medium", "category": "headers", "params": { "reportOnly": false } } ],
  "tls": {
    "status": "ok",                    // as in /quick
    "negotiated": { "version": "TLS 1.3", "cipher": "…", "keyExchange": "(EC)DHE", "group": "x25519", "alpn": "h2", "hrr": false } ,
    "versions": { "TLS 1.3": true, "TLS 1.2": true, "TLS 1.1": false, "TLS 1.0": false },
    "tls12": { "cipher": "…", "keyExchange": "ECDHE", "group": "x25519", "dhBits": null, "secureRenegotiation": true, "extendedMasterSecret": true },
    "acceptsRsaKeyExchange": false,    // or the accepted suite name
    "accepts3DES": false, "acceptsRC4": false,
    "postQuantum": "X25519MLKEM768",   // or false
    "ocspStapled": true, "sctViaTls": 0, "error": null
  },
  "certificate": {
    "subject": { "CN": "github.com" }, "issuer": { "CN": "Sectigo …", "O": "Sectigo Limited", "C": "GB" },
    "serial": "…", "notBefore": "…", "notAfter": "…", "daysLeft": 61,
    "key": { "type": "ECDSA", "curve": "P-256", "bits": 256 }, "signatureAlgorithm": "ecdsaWithSHA256",
    "san": ["github.com", "www.github.com"], "ipSan": [], "sctEmbedded": 3, "mustStaple": false,
    "validation": "DV",               // "DV" | "OV" | "IV" | "EV" | null
    "selfIssued": false, "hostnameMatches": true,
    "sha256": "AB:CD:…", "spkiSha256": "base64…", "ocspUrl": "http://…"
  },
  "chain": [ { "subject": {}, "issuer": {}, "notAfter": "…", "key": {}, "signatureAlgorithm": "…", "isCA": true } ],
  "http": {
    "finalStatus": 200, "chain": [ { "url": "…", "status": 301, "location": "…" } ],
    "headers": { "strict-transport-security": "max-age=31536000", "server": "…" },
    "cookies": [ { "name": "_gh_sess", "secure": true, "httpOnly": true, "sameSite": "Lax" } ],
    "httpRedirect": { "status": 301, "location": "https://github.com/", "toHttps": true },   // or { "error": "…" } or null
    "cdn": "Fastly",                   // or null
    "error": null, "tlsFetchFailed": false, "certAcceptedByCloudflare": true
  },
  "dns": { "a": [], "aaaa": [], "dnssec": false, "caa": { "at": "github.com", "records": [ { "flags": 0, "tag": "issue", "value": "digicert.com" } ] },
           "https": { "alpn": ["h2"], "ech": false }, "behindCloudflare": false },
  "dnsError": null,
  "email": { "domain": "github.com", "mx": [], "spf": "v=spf1 …", "spfAll": "~all", "dmarc": "v=DMARC1; p=reject", "dmarcPolicy": "reject" },
  "securityTxt": { "present": true, "contact": "https://…", "expires": "…", "expired": false },
  "hstsPreload": { "github.com": "preloaded" },
  "server": {
    "resolvedIps": ["140.82.112.3"], "browserIp": "140.82.112.3",
    "resolved": { /* ipInfo */ }, "browser": { /* ipInfo */ },
    "sameNetwork": true, "cdn": "Fastly"
  },
  "domain": { "domain": "github.com", "source": "RDAP", "registered": "…", "expires": "…", "updated": "…", "ageDays": 6998, "expiresInDays": 600,
              "registrar": "MarkMonitor Inc.", "status": [], "nameservers": [], "dnssecSigned": false },   // or { "domain": "…", "error": "unavailable" }
  "links": { "ssllabs": "…", "observatory": "…", "crtsh": "…", "hstspreload": "…", "internetnl": "…" }
}
```
When `tls.status` is not `ok`, the measurement fields (`negotiated`, `versions`, `tls12`, `accepts*`, `postQuantum`,
`ocspStapled`) are `null`, and `error` explains a `failed` status. With `status = ok`, `error` holds the main probe's
failure when only an older protocol probe succeeded (e.g. a TLS 1.0-only server).
For hosting-platform subdomains `domain` is `{ "name", "platform": true, "suffix", "ageDays": null }` (see `/v1/quick`) and no registration-based `domain.*`
findings (`new`, `young`, `expiring`, `status.*`, `registry_lock`) are emitted; the hostname-based ones (`shared_platform`, `dynamic_dns`, `brand_impersonation`, …) still are.

New in 2.1 (all optional; older servers omit them, so treat a missing field as unknown):
- `hostSignals`: as in `/v1/quick`.
- `certificate.issuedDaysAgo` (days since `notBefore`), `certificate.lifetimeDays`, `certificate.sanCount`, `certificate.wildcard` (any SAN is `*.…`).
- `http.chain` now also follows HTTPS redirects to other hosts **of the same registrable domain** (`example.com` → `www.example.com`, max 6 requests), so `headers`/`cookies` describe the page a visitor actually lands on (HSTS is taken from the first response when present).
- `http.finalUrl`: the last URL fetched in `chain`.
- `http.leaves`: `{ "url", "host", "https": bool, "crossSite": bool }` when the HTTPS chain ends in a redirect that was not followed: to another registrable domain (`crossSite: true`) or down to plain HTTP (`https: false`); else `null`. The target is not fetched.
- `http.hsts`: `{ "maxAge", "includeSubDomains", "preload", "preloadReady" }` parsed from the audited host's own HSTS header, or `null`. `preloadReady` = the header meets hstspreload.org's requirements (max-age ≥ 31536000, includeSubDomains, preload).
- `http.http3`: HTTP/3 is advertised, by `Alt-Svc` (`h3=`) or by the DNS HTTPS record's ALPN. `alt-svc` is also kept in `http.headers`.
- `http.httpRedirect` gains `hops` (`[{ url, status, location }]`, max 4), `finalUrl` and `crossSite`. It follows plain-HTTP redirects within the same registrable domain (`http://a.com` → `http://www.a.com` → `https://www.a.com`) and stops at the first HTTPS URL, which it does not fetch. `toHttps` now means "the chain eventually reaches HTTPS" (it used to be the first hop only); `status`/`location` are still the first hop's.
- `email.mtaSts`: `{ "record", "mode": "enforce" | "testing" | "none" | null, "error" }` when `_mta-sts` TXT exists (the policy at `https://mta-sts.<domain>/.well-known/mta-sts.txt` is fetched for `mode`; `mode: null` + `error` when it can't be fetched or parsed), else `null`. Only looked up when the domain has a non-null MX.
- `email.tlsRpt`: the `_smtp._tls` TXT record (`v=TLSRPTv1; …`) or `null`. Only looked up when the domain has a non-null MX.
- `email.bimi`: `{ "record", "logo", "certificate" }` from `default._bimi` (logo = `l=` URL, certificate = `a=` VMC URL) or `null`. Only looked up when DMARC is `quarantine` or `reject`.

`ipInfo` = `{ ip, asn, asName, prefix, registryCountry, ptr, provider, kind, geo: { countryCode, country, region, city, isp, org, hosting, mobile, proxy, source } | null }`.

### Finding ids

The server returns language-neutral finding ids, and the extension translates them. `params` holds every dynamic value. Severities: `critical` `high` `medium` `low` `info` `pass`. Score = 100 − (critical 40, high 20, medium 10, low 3) per finding.

| id | severity | category | params |
|---|---|---|---|
| `tls.v13.supported` | pass | tls | |
| `tls.v13.missing` | medium | tls | `negotiated` |
| `tls.v10.enabled` | medium | tls | |
| `tls.v11.enabled` | medium | tls | |
| `tls.legacy.disabled` | pass | tls | |
| `tls.negotiated.rsa` | high | tls | `cipher` |
| `tls.rsa_kx.accepted` | low | tls | `cipher` |
| `tls.3des.accepted` | medium | tls | `cipher` |
| `tls.rc4.accepted` | high | tls | `cipher` |
| `tls.dh.weak` | medium | tls | `bits` |
| `tls.renegotiation.insecure` | low | tls | |
| `tls.pq.supported` | pass | tls | `group` |
| `tls.pq.missing` | info | tls | |
| `tls.ocsp.missing` | info | tls | |
| `tls.cloudflare.assumed` | pass | tls | |
| `tls.blocked` | info | tls | |
| `tls.unreachable` | high | tls | `error` |
| `tls.fetch_failed` | medium | tls | `error` |
| `cert.expired` | critical | cert | `notAfter` |
| `cert.expiring` | high (<14 d) / medium (<30 d) | cert | `days` |
| `cert.valid` | pass | cert | `days` |
| `cert.name_mismatch` | critical | cert | `names` (array, ≤ 8) |
| `cert.self_signed` | critical | cert | |
| `cert.weak_signature` | high | cert | `algorithm` |
| `cert.weak_key` | high | cert | `bits` |
| `cert.no_sct` | medium | cert | |
| `cert.untrusted` | critical | cert | `error` |
| `cert.org_identified` | pass | cert | `org`, `level` (`OV` / `IV` / `EV`) |
| `cert.new_on_young_domain` | low | cert | `certDays` (≤ 7), `domainDays` (< 90) |
| `headers.hsts.missing` | medium | headers | |
| `headers.hsts.short` | low | headers | `maxAge` |
| `headers.hsts.ok` | pass | headers | `includeSubDomains`, `preload` (bool) |
| `headers.hsts.preload_ready` | pass | headers | (header qualifies for the preload list, not on it yet) |
| `headers.csp.missing` | medium | headers | `reportOnly` (bool) |
| `headers.csp.unsafe_inline` | low | headers | |
| `headers.csp.unsafe_eval` | low | headers | |
| `headers.csp.ok` | pass | headers | |
| `headers.nosniff.missing` | low | headers | |
| `headers.clickjacking.missing` | low | headers | |
| `headers.referrer.missing` | info | headers | |
| `headers.referrer.unsafe_url` | low | headers | |
| `headers.version_leak` | low | headers | `header`, `value` |
| `headers.cors.wildcard_credentials` | medium | headers | |
| `cookie.insecure` | medium | cookies | `name` |
| `cookie.no_samesite` | info | cookies | `name` |
| `http.redirect.ok` | pass | http | |
| `http.redirect.missing` | high | http | `status` |
| `http.redirect.downgrade` | medium | http | `to` (URL) |
| `http.redirect.cross_site` | info | http | `to` (host) |
| `http.h3.supported` | pass | http | |
| `http.unreachable` | info | http | `error` |
| `http.hsts_preloaded` | pass | http | `domain` |
| `http.security_txt.missing` | info | http | |
| `http.security_txt.expired` | low | http | |
| `dns.caa.present` | pass | dns | `at`, `issuers` (array) |
| `dns.caa.missing` | low | dns | |
| `dns.caa.no_accounturi` | info | dns | |
| `dns.dnssec.ok` | pass | dns | |
| `dns.dnssec.missing` | low | dns | |
| `dns.ech.present` | pass | dns | |
| `dns.ipv6.missing` | info | dns | |
| `domain.new` | high | domain | `days` (< 30) |
| `domain.young` | low | domain | `days` (< 365) |
| `domain.expiring` | medium | domain | `days` (< 30) |
| `domain.status.hold` | high | domain | `status` (`clientHold` / `serverHold`) |
| `domain.status.pending_delete` | high | domain | |
| `domain.registry_lock` | pass | domain | |
| `domain.brand_impersonation` | high (`embedded`) / medium (`domain`) / low (`subdomain`; info when the registrable domain is ≥ 1 year old) | domain | `brand`, `official` |
| `domain.abused_tld` | low | domain | `tld` |
| `domain.deep_subdomain` | low | domain | `depth` (≥ 4) |
| `domain.shared_platform` | info | domain | `suffix` |
| `domain.dynamic_dns` | info | domain | `suffix` |
| `domain.ip_host` | low | domain | |
| `server.network_mismatch` | info | server | `browserIp`, `browserAsn`, `browserNet`, `resolvedIp`, `resolvedAsn`, `resolvedNet` |
| `email.spf.missing` | low | email | `domain` |
| `email.spf.plus_all` | medium | email | |
| `email.dmarc.missing` | low | email | `domain` |
| `email.dmarc.none` | info | email | |
| `email.dmarc.ok` | pass | email | `policy` |
| `email.mta_sts.ok` | pass | email | |
| `email.mta_sts.testing` | info | email | `mode` (`testing` / `none`) |
| `email.mta_sts.invalid` | low | email | `error` |
| `email.tls_rpt.ok` | pass | email | |
| `email.bimi.ok` | pass | email | |

## `GET /v1/badge.svg?host=<host>`

Returns a shields.io-style SVG badge ("SitePassport | A+") that site owners can embed in a README. It reuses the audit, cached for 12 h. If the audit fails, the badge reads "unknown". It is subject to the audit rate limit (charged only when an audit actually runs). Optional `port` (same policy as the other endpoints).
Graded badges are sent with `Cache-Control: public, max-age=43200`; an "unknown" badge is sent with `no-cache` so it is retried.

## Rate limits (public mode)

If the server has the [Workers Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) bindings, it limits each client IP: `RL_QUICK` (default 120 / 60 s), `RL_AUDIT` (default 20 / 60 s) and the badge endpoint (shares `RL_AUDIT`). When the bindings are missing, there is no limit.
