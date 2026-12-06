# Chrome Web Store listing — English

**Name:** SitePassport — Website Security Check
**Category:** Privacy & Security
**Language:** English (+ Chinese (Simplified) localized listing)

## Short description (≤ 132 chars)
Check any website's ID before you trust it: TLS grade, certificate, server location, domain age and phishing red flags.

## Detailed description

The padlock says the connection is encrypted. It doesn't say the site was registered three days ago.

SitePassport gives every website a passport:

🌍 SERVER LOCATION: the country and city of the server you actually reached
🏢 OPERATED BY: cloud provider, CDN, data center or home ISP
📅 REGISTERED: domain age. Brand-new domains are the #1 phishing signal
🔒 CONNECTION: TLS 1.3, forward secrecy, post-quantum key exchange
🪪 CERTIFICATE: who vouches for the site, and until when
🏅 GRADE: an A+ to F stamp from 60+ passive security checks

WHAT YOU GET
• A toolbar icon that turns green, amber or red on every site
• Brand-impersonation alerts: paypal.com.secure-verify.top and friends get a red FAKE badge
• "Changed since your last visit": know when a familiar site suddenly has a different certificate authority, country or network
• Watchlist: daily re-checks of the sites you care about, with warnings for expiring certificates and grade drops
• Type "sp example.com" in the address bar to open any site's report
• Alerts for brand-new domains and look-alike addresses (e.g. a Cyrillic “а” in “apple”)
• A full security report: TLS versions and weak ciphers, certificate chain and transparency, HSTS/CSP and other security headers, cookies, CAA/DNSSEC/ECH, SPF/DMARC, domain registration and server network
• Optional DNS-hijack check that compares your browser's real IP with public DNS
• Right-click any link → “Check this link with SitePassport”
• Shareable passport cards and a live README grade badge for site owners
• English and Simplified Chinese, light and dark themes, Alt+Shift+P

PRIVATE BY DESIGN
• Only the hostname (e.g. example.com) is sent, never full URLs, page content, cookies or history
• Private and intranet addresses are never checked, and you can exclude any site
• No account, no ads, no tracking
• 100% open source (MIT): https://github.com/jiangmuran/sitepassport

FREE SERVER, OR YOUR OWN
Browsers don't let extensions see TLS details, so a small server does the measuring. Use the free official server, or deploy the open-source Cloudflare Worker to your own account in five minutes and switch to it in Settings.

## Single purpose
Show users the security and identity facts of the website they are visiting (connection security, certificate, server location, domain age) and warn about risky sites.

## Permission justifications
- **tabs:** read the active tab's URL to show a security verdict on the toolbar icon for the current site.
- **storage:** store settings, cached results and a short local history.
- **notifications:** optional alerts when a site is brand-new or uses a look-alike address.
- **contextMenus:** the “Check this link with SitePassport” menu item.
- **favicon:** show the site's icon on its passport.
- **webRequest + host access (optional, requested at runtime):** only to read the IP address of the main page's connection for the optional DNS-hijack comparison. Page content is never read or modified.
- **Remote code:** none. All code ships in the package.

## Data usage disclosure
- Collects: **Website content? No. Web history? No.** The hostname of visited sites is sent to the check server to perform the check (disclose under “Web history” if the dashboard requires it, with the note that only hostnames are sent and nothing is linked to the user).
- Not sold, not used for ads, not used for creditworthiness. Complies with Limited Use.
- Privacy policy URL: https://github.com/jiangmuran/sitepassport/blob/main/PRIVACY.md

## Assets
- Icon 128: `store/images/icon-128.png`
- Small promo tile 440×280: `store/images/promo-small-440x280.png`
- Marquee 1400×560: `store/images/promo-marquee-1400x560.png`
- Screenshots 1280×800: `store/screenshots/en/1-5.png`
