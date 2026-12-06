// Registrable domain, hosting-platform suffixes and domain registration data (RDAP, WHOIS fallback).
import { memo } from "./lib/memo.js";
import { UA } from "./version.js";

// Multi-label public suffixes (country-code second-level domains). The registrable domain is one label more.
export const MULTI_SUFFIX = new Set([
  // China
  "com.cn", "net.cn", "org.cn", "gov.cn", "edu.cn", "ac.cn", "mil.cn",
  // UK
  "co.uk", "org.uk", "ac.uk", "gov.uk", "me.uk", "ltd.uk", "plc.uk", "net.uk", "nhs.uk", "sch.uk",
  // Australia / New Zealand
  "com.au", "net.au", "org.au", "edu.au", "gov.au", "id.au", "asn.au",
  "co.nz", "net.nz", "org.nz", "govt.nz", "ac.nz", "school.nz", "geek.nz",
  // Japan
  "co.jp", "ne.jp", "or.jp", "ac.jp", "go.jp", "ad.jp", "ed.jp", "gr.jp", "lg.jp",
  // Hong Kong / Taiwan / Macau
  "com.hk", "net.hk", "org.hk", "edu.hk", "gov.hk", "idv.hk",
  "com.tw", "net.tw", "org.tw", "edu.tw", "gov.tw", "idv.tw", "com.mo",
  // Singapore / Malaysia / Indonesia / Thailand / Philippines / Vietnam
  "com.sg", "net.sg", "org.sg", "edu.sg", "gov.sg",
  "com.my", "net.my", "org.my", "edu.my", "gov.my",
  "co.id", "or.id", "ac.id", "go.id", "web.id",
  "co.th", "in.th", "ac.th", "go.th", "or.th",
  "com.ph", "net.ph", "org.ph", "gov.ph",
  "com.vn", "net.vn", "org.vn", "edu.vn", "gov.vn",
  // Korea
  "co.kr", "or.kr", "ne.kr", "go.kr", "ac.kr", "re.kr",
  // India / Pakistan / Bangladesh
  "co.in", "net.in", "org.in", "firm.in", "gen.in", "ind.in", "ac.in", "edu.in", "gov.in", "res.in",
  "com.pk", "org.pk", "com.bd",
  // Americas
  "com.br", "net.br", "org.br", "gov.br", "edu.br", "art.br", "blog.br",
  "com.mx", "org.mx", "gob.mx", "edu.mx", "com.ar", "gob.ar", "com.co", "gov.co",
  "com.pe", "com.ve", "com.uy", "com.ec", "cl.cl",
  // Europe / Middle East / Africa
  "com.tr", "org.tr", "gov.tr", "edu.tr", "com.ua", "org.ua", "co.il", "org.il", "ac.il", "gov.il",
  "com.sa", "com.eg", "co.ke", "com.ng", "co.za", "org.za", "gov.za", "ac.za", "com.pl", "co.at", "or.at",
  "com.ru", "com.cy", "com.gr",
]);

// Hosting platforms that give every customer a subdomain (private PSL entries).
// For these, RDAP of the platform's own domain would say "old domain" for any page hosted there
// (including phishing pages), so domain age is not reported and no domain.* findings are emitted.
export const PLATFORM_SUFFIX = new Set([
  "github.io", "gitlab.io", "pages.dev", "workers.dev", "r2.dev", "trycloudflare.com", "vercel.app", "now.sh",
  "netlify.app", "netlify.com", "herokuapp.com", "appspot.com", "web.app", "firebaseapp.com", "blogspot.com",
  "cloudfront.net", "azurewebsites.net", "azurestaticapps.net", "azureedge.net", "onrender.com", "fly.dev",
  "glitch.me", "repl.co", "replit.app", "surge.sh", "myshopify.com", "wixsite.com", "wordpress.com",
  "000webhostapp.com", "ngrok.io", "ngrok-free.app", "ngrok.app", "deno.dev", "pythonanywhere.com",
  "readthedocs.io", "codeberg.page", "neocities.org", "framer.app", "webflow.io", "carrd.co", "bitbucket.io",
  "sharepoint.com", "translate.goog", "web.core.windows.net",
]);

// Dynamic-DNS and tunnel services: anyone can point a name here at any machine in seconds.
// They are platform suffixes too (same registrable-domain and domain-age rules).
export const DYNAMIC_SUFFIX = new Set([
  "duckdns.org", "ddns.net", "no-ip.org", "no-ip.biz", "no-ip.info", "hopto.org", "zapto.org", "sytes.net", "servehttp.com",
  "serveftp.com", "myftp.org", "myftp.biz", "redirectme.net", "freeddns.org", "dynu.net", "dynu.com", "ddnsfree.com",
  "dyndns.org", "dyndns.info", "dynalias.com", "homeip.net", "mooo.com", "us.to", "afraid.org", "chickenkiller.com",
  "changeip.com", "3utilities.com", "freemyip.com", "dynv6.net", "ydns.eu", "nsupdate.info", "dedyn.io", "ipv64.net",
  "ngrok.io", "ngrok-free.app", "ngrok.app", "ngrok-free.dev", "ngrok.dev", "trycloudflare.com", "loca.lt", "serveo.net",
  "localtunnel.me", "pagekite.me", "localhost.run", "lhr.life", "telebit.io", "bore.pub", "devtunnels.ms", "tunnelmole.net",
]);
for (const s of DYNAMIC_SUFFIX) PLATFORM_SUFFIX.add(s);

// Longest matching suffix from the given set (labels joined with "."), or null.
function matchSuffix(labels, set) {
  for (let n = Math.min(labels.length - 1, 4); n >= 2; n--) {
    const s = labels.slice(-n).join(".");
    if (set.has(s)) return s;
  }
  return null;
}

// Platform kind for a platform suffix: "dynamic" (dynamic DNS / tunnel) or "hosting".
export const platformKind = (suffix) => (DYNAMIC_SUFFIX.has(suffix) ? "dynamic" : "hosting");

// Registrable domain ("eTLD+1"), treating platform suffixes as public suffixes.
export function baseDomain(host) {
  const l = host.split(".");
  if (l.length <= 2) return host;
  const suffix = matchSuffix(l, PLATFORM_SUFFIX) || matchSuffix(l, MULTI_SUFFIX);
  const n = suffix ? suffix.split(".").length + 1 : 2;
  return l.length <= n ? host : l.slice(-n).join(".");
}

// If host is a customer subdomain on a hosting platform, returns the platform suffix, else null.
export function platformSuffix(host) {
  const l = host.split(".");
  const s = matchSuffix(l, PLATFORM_SUFFIX);
  return s && l.length > s.split(".").length ? s : null;
}

async function rdapUncached(domain) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 7000);
  try {
    const r = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { headers: { accept: "application/rdap+json, application/json", "user-agent": UA }, signal: ac.signal });
    if (!r.ok) { try { await r.body?.cancel(); } catch {} return null; }
    const j = await r.json();
    const ev = (a) => { const e = (j.events || []).find((x) => x.eventAction === a); return e ? e.eventDate : null; };
    const reg = (j.entities || []).find((e) => (e.roles || []).includes("registrar"));
    let registrar = null;
    if (reg) {
      const fn = ((reg.vcardArray || [])[1] || []).find((x) => x[0] === "fn");
      registrar = (fn && fn[3]) || reg.handle || null;
    }
    return {
      source: "RDAP", registered: ev("registration"), expires: ev("expiration"), updated: ev("last changed"),
      registrar, status: j.status || [], nameservers: (j.nameservers || []).map((n) => (n.ldhName || "").toLowerCase()).filter(Boolean),
      dnssecSigned: j.secureDNS ? !!j.secureDNS.delegationSigned : null,
    };
  } catch { return null; } finally { clearTimeout(timer); }
}

// RDAP is memoized for 24 h per registrable domain.
export const rdapDomain = (domain, fresh = false) => memo(`rdap/${domain}`, 86400, () => rdapUncached(domain), { fresh });

const daysSince = (iso) => (iso && !isNaN(new Date(iso)) ? Math.floor((Date.now() - new Date(iso)) / 86400000) : null);
const daysUntil = (iso) => (iso && !isNaN(new Date(iso)) ? Math.floor((new Date(iso) - Date.now()) / 86400000) : null);

// Full domain record for /v1/audit. `whois` is an optional fallback function (domain) => record | null,
// injected by the caller so this module stays free of cloudflare:sockets.
export async function domainAudit(domain, { whois = null, fresh = false } = {}) {
  let r = await rdapDomain(domain, fresh);
  if (!r && whois) r = await whois(domain).catch(() => null);
  if (!r) return { domain, error: "unavailable" };
  return {
    domain, source: r.source, registered: r.registered || null, expires: r.expires || null, updated: r.updated || null,
    ageDays: daysSince(r.registered), expiresInDays: daysUntil(r.expires),
    registrar: r.registrar || null, status: r.status || [], nameservers: r.nameservers || [], dnssecSigned: r.dnssecSigned ?? null,
  };
}

// Short domain record for /v1/quick (RDAP only, no WHOIS fallback).
export async function domainQuick(domain) {
  const r = await rdapDomain(domain);
  if (!r) return null;
  return { name: domain, registered: r.registered || null, ageDays: daysSince(r.registered) };
}

// Domain object for hosting-platform subdomains (age intentionally unknown).
export const platformDomain = (name, suffix) => ({ name, platform: true, suffix, ageDays: null });
