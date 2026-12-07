# Publishing to the Chrome Web Store

This is the checklist and the copy-paste answers for the Developer Dashboard. Most rejections come from the **Privacy practices** tab, so those answers are written out in full below.

## 0. Before you build

1. ✅ The official server is live at https://sitepass.extapi.muran.tech (custom domain, rate limits bound, geolocation `auto` with fallback). Self-hosters: see [SELF_HOSTING.md](SELF_HOSTING.md).
2. ✅ `OFFICIAL_SERVER` in `extension/src/shared/config.js` points at it.
3. Bump `version` in `extension/manifest.json` and tag `vX.Y.Z`. The *Release* workflow attaches the zip.
4. Build locally with `npm run package`, which writes `dist/sitepassport-<version>.zip`. The script refuses to build while `OFFICIAL_SERVER` is still the placeholder.

## 1. Store listing

| field | value |
|---|---|
| Name | from `_locales/*/messages.json` (`extName`) |
| Summary | `store/listing.en.md` / `store/listing.zh_CN.md` → *Short description* |
| Description | same files → *Detailed description* |
| Category | **Privacy & Security** |
| Language | English, plus a localized Chinese (Simplified) listing |
| Icon | `store/images/icon-128.png` |
| Screenshots (1280×800) | `store/screenshots/en/1–5.png` (zh listing: `store/screenshots/zh/1–5.png`) |
| Small promo tile (440×280) | `store/images/promo-small-440x280.png` (zh: `…-zh.png`) |
| Marquee (1400×560) | `store/images/promo-marquee-1400x560.png` (zh: `…-zh.png`) |
| Homepage URL | https://jiangmuran.github.io/sitepassport/ |
| Support URL | https://github.com/jiangmuran/sitepassport/issues |

To regenerate everything: `npm run assets`, `npm run screenshots`, then `node scripts/store-shots.mjs`.

## 2. Privacy practices tab

### Single purpose

> SitePassport shows the security "passport" of the website in the current tab: its TLS/certificate status, server location and operator, domain age, and phishing warning signs. That information appears as a toolbar verdict, a popup and a full report.

### Permission justifications

| permission | justification |
|---|---|
| `storage` | Saves the user's settings, the list of excluded sites, recent check history and cached results on the device. |
| `tabs` | Reads the hostname of the active tab so the toolbar icon can show that site's verdict, and opens the full report in a new tab. No page content is read. |
| `notifications` | Optional alerts when the user visits a brand-new domain, a look-alike address or an unencrypted page. Each alert type can be turned off in Settings. |
| `contextMenus` | Adds "Check this link with SitePassport" to the right-click menu for links. |
| `favicon` | Shows the site's own favicon as the "photo" on its passport card. |
| `alarms` | Re-checks the sites the user chose to watch about once a day, so certificate expiry or a sudden change can be flagged. |
| `webRequest` (optional, requested at runtime) | Only when the user turns on *Compare with the IP your browser really used*. It reads the server IP of top-level page loads to detect DNS tampering. Request and response bodies are never read. |
| host permission `<all_urls>` (optional, requested at runtime) | Required by `webRequest` above for the same opt-in feature. Not requested at install. |
| Remote code | **No.** All code ships in the package; the extension only fetches JSON data from the check server. |

### Data usage disclosures

Tick **Website content: no**. The only data sent is the hostname of the site being checked, which counts as *Web history* in the dashboard's taxonomy. Tick **Web history** and explain:

> Only the hostname (for example example.com) of a site being checked is sent to the check server, which is the official SitePassport server or one the user hosts. It is used solely to perform that site's security checks. Full URLs, paths, page content, cookies and form data are never collected. Data is not sold, not used for advertising, and not used for creditworthiness or lending.

Then certify all three statements: not sold to third parties, not used for unrelated purposes, not used for creditworthiness.

Privacy policy URL: https://github.com/jiangmuran/sitepassport/blob/main/PRIVACY.md

### Test instructions (for the reviewer)

> No account or login is needed. After installing, open any website (for example https://github.com) and click the toolbar icon: the popup shows the site's passport, and "Full report" opens the complete check. To see warnings, visit https://expired.badssl.com (expired certificate) or http://http.badssl.com (no encryption). The extension contacts only its check server, https://sitepass.extapi.muran.tech, and sends only the hostname.

## 3. Distribution

- Visibility: Public. Regions: all. Pricing: free.

## 3b. Microsoft Edge Add-ons

Partner Center: https://partner.microsoft.com/dashboard/microsoftedge. Upload the same zip unchanged.

| page | field | value |
|---|---|---|
| Availability | Visibility / Markets | Public / all markets |
| Properties | Category | **Productivity** (Edge has no security category) |
| Properties | Privacy policy required? | **Yes**: https://github.com/jiangmuran/sitepassport/blob/main/PRIVACY.md |
| Properties | Website | https://jiangmuran.github.io/sitepassport/ |
| Properties | Support contact | https://github.com/jiangmuran/sitepassport/issues |
| Properties | Mature content | No |
| Store listings | Languages | English (United States), plus Chinese (Simplified) |
| Store listings | Description | *Detailed description* from `store/listing.en.md` / `store/listing.zh_CN.md` |
| Store listings | Short description | *Short description* from the same files |
| Store listings | Extension Store logo | `store/images/logo-300.png` |
| Store listings | Small promotional tile | `store/images/promo-small-440x280.png` (zh: `…-zh.png`) |
| Store listings | Screenshots | `store/screenshots/en/1–5.png` (zh: `store/screenshots/zh/1–5.png`) |
| Store listings | Large promotional tile | `store/images/promo-marquee-1400x560.png` (zh: `…-zh.png`) |
| Store listings | Search terms | website security, phishing, TLS, SSL certificate, domain age, server location, privacy |
| Submit | Notes for certification | Same text as *Test instructions* above |

## 4. After approval

- Replace the "Coming soon" install links in `README.md`, `README.zh-CN.md` and the `#install` button in `site/index.html` with the store URL.
- Add the Chrome Web Store version and users badges to the README.
