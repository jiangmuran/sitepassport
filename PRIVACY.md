# SitePassport Privacy Policy

_Last updated: 2026-12-06 (version 4.1)_

SitePassport is a browser extension that shows a website's security "passport": TLS version, certificate, server location, domain age and related checks. Browsers don't expose TLS details to extensions, so the checks run on a small server. That is either the official SitePassport server or one you host yourself.

## What leaves your browser

When a site is checked, the extension sends the check server:

| data | when | why |
|---|---|---|
| **Hostname and port** (e.g. `example.com`, `443`) | When you open a site with *Check sites automatically* on (default after onboarding), or when you open the popup or report | The server needs it to connect to the site and look up its DNS, certificate and domain records. |
| **IP address your browser connected to** | Only if you turn on *Compare with the IP your browser really used* | To show the exact server you reached and to detect DNS tampering. |
| **Hostnames on your watchlist** | About once a day, in the background, only for sites you chose to *Watch* | To re-check them and warn you about expiring certificates, grade drops or sudden changes. Remove a site from the watchlist to stop this. |
| **Language preference** (`en` / `zh-CN`) | With full reports | For localized place names. |
| **Extension version** | Every request (`X-SitePassport-Client` header) | Compatibility. |

The extension **never** sends full URLs, paths, query strings, page content, form data, cookies, browsing history lists or identifiers. It never reads page content: it has no content scripts.

The extension never checks:
- private or intranet addresses (`localhost`, `192.168.x.x`, `*.local`, single-label names)
- IP-address URLs
- any domain you add to *Never check these sites*

## The official server

The official server runs at `https://sitepass.extapi.muran.tech` on Cloudflare Workers, with request logging turned off.

- It processes each request in memory to produce the result, then returns it.
- **Results are cached at Cloudflare's edge**, keyed by hostname, so repeat checks are fast: 30 minutes for quick checks, 10 minutes for full reports, 24 hours for domain-registration lookups. These caches aren't linked to you or your IP.
- **We don't log hostnames together with IP addresses.** No account, cookie or fingerprint exists. Your IP address is used transiently by Cloudflare's rate limiter to prevent abuse.
- Cloudflare operates the infrastructure (see [Cloudflare's privacy policy](https://www.cloudflare.com/privacypolicy/)).
- To build its answer, the server contacts third parties **using the hostname or server IP, never anything about you**: the website itself, Cloudflare DNS-over-HTTPS, Team Cymru (IP → network), the geolocation providers (ip-api.com, falling back to GeoJS, ipinfo.io or RIPEstat), rdap.org / WHOIS servers (domain age) and hstspreload.org.

## Data stored in your browser

All of this stays on your device and is never synced or uploaded:

- your settings
- a short history of sites you opened full reports for (up to 40)
- a compact "last seen passport" per site, so SitePassport can tell you when a site changed since your last visit. It holds the certificate issuer, country, network and TLS version, for up to 500 sites.
- your watchlist (up to 100 sites)
- a counter of how many checks you've run, used only to show a one-time "star us on GitHub" card
- session caches that are cleared when the browser closes

You can clear the history, the remembered passports and the watchlist in Settings. Uninstalling the extension deletes everything.

## Self-hosting

In *Settings → Check server → Self-hosted* you can point the extension at your own server. Then no data goes to the official server at all.

## Permissions

| permission | used for |
|---|---|
| `tabs` | Reading the current tab's URL to show the toolbar verdict. |
| `storage` | Settings, cache and history. |
| `notifications` | Optional alerts for brand-new or look-alike domains, sudden changes, and watchlist warnings. |
| `alarms` | The daily re-check of sites on your watchlist. |
| `contextMenus` | "Check this link with SitePassport". |
| `favicon` | Showing the site's icon on its passport. |
| `webRequest` + all sites *(optional, asked only when you enable it)* | Reading only the IP address of the main page's connection. |

## Chrome Web Store Limited Use

SitePassport's use of information received from Google APIs adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements. Data is used only to provide the extension's single purpose, website security checks. It is not sold, not used for advertising and not transferred for any other purpose.

## Contact

Open an issue at https://github.com/jiangmuran/sitepassport/issues.
