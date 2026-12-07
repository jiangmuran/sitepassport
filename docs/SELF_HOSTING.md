# Self-hosting the SitePassport server

The extension ships with the free official server. If you'd rather not send hostnames to a server someone else runs, deploy your own. It takes about five minutes and fits in Cloudflare's free Workers plan.

## Option A: wrangler (recommended)

```sh
git clone https://github.com/jiangmuran/sitepassport
cd sitepassport/server
npm install
npx wrangler login
npx wrangler deploy
```

Wrangler prints a URL such as `https://sitepassport.<your-subdomain>.workers.dev`.

### Make it private (recommended for personal use)

1. In the extension, open **Settings → Check server → Self-hosted → Generate**. A random token is created and copied.
2. Store it on the Worker:
   ```sh
   npx wrangler secret put AUTH_TOKEN
   ```
3. Paste the Worker URL into **Server URL**, then click **Test connection**. You should see `Connected: server 2.0.0, private mode`.

Without `AUTH_TOKEN` the server runs in public mode: anyone who finds the URL can use it, and only ports 443/8443 are allowed.

## Option B: paste into the Cloudflare dashboard

1. Download `sitepassport-worker.js` from the latest [release](https://github.com/jiangmuran/sitepassport/releases), or build it with `npm run bundle` (it ends up at `server/dist/worker.js`).
2. In the Cloudflare dashboard, go to **Workers & Pages → Create → Worker → Hello World → Deploy**, then **Edit code**. Replace everything with the file's contents and click **Deploy**.
3. Optional: under **Settings → Variables and Secrets**, add the secret `AUTH_TOKEN`.

## Configuration

| name | kind | default | meaning |
|---|---|---|---|
| `AUTH_TOKEN` | secret | unset | Enables private mode (bearer token required). |
| `ALLOWED_PORTS` | var | `443,8443` in public mode, every port in private mode | Ports that may be checked. 25 is always blocked. |
| `GEO_PROVIDER` | var | `auto` | `auto` tries ip-api → GeoJS → ipinfo (with `IPINFO_TOKEN`) → RIPEstat, skipping any source that is rate-limited. Or give your own comma list from `ip-api`, `geojs`, `ipinfo`, `ripe`, `ipwhois`, or `none`. |
| `IPINFO_TOKEN` | secret | unset | Token for the `ipinfo` provider. |
| `RL_QUICK`, `RL_AUDIT` | rate-limit bindings | none | Per-IP rate limits. See `server/wrangler.toml`. |

## Running a public instance (like the official one)

Before you announce a public server:

- **Use a custom domain** (Workers → Settings → Domains & Routes). The Workers Cache API does nothing on `*.workers.dev`, so without one every request is computed again.
- **Turn on rate limits.** Uncomment the two `[[ratelimits]]` blocks in `wrangler.toml`.
- **Geolocation falls back across free sources.** ip-api.com (the richest data, and the only free source of hosting/mobile flags) allows 45 requests a minute and non-commercial use only. When it runs out, `auto` moves on to GeoJS and RIPEstat until ip-api's window resets. Results are cached per IP for 6 hours; failed lookups only for 10 minutes. Adding an `IPINFO_TOKEN` (ipinfo Lite is free, country + ASN) adds one more fallback.
- **Publish a privacy policy.** The repository's [PRIVACY.md](../PRIVACY.md) describes the official server, and you can adapt it.

Then set `OFFICIAL_SERVER` in `extension/src/shared/config.js` to your domain. `npm run package` won't build a store zip until you do.

## Known limits

- **Sites behind Cloudflare** can't be handshake-tested from a Worker: Cloudflare won't let Workers open raw TCP connections to its own IPs. Such sites are reported as TLS 1.3 (Cloudflare's default) and marked "not measured". Everything else (DNS, HTTP headers, domain, server) is still checked.
- Checks run from Cloudflare's network. Results describe how the site is configured, not your local network path. The exception is the optional "browser IP" comparison.
