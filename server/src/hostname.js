// Hostname heuristics (no network): brand impersonation, subdomain depth, abused TLDs, shared platforms, raw IPs.
// Pure and cheap, so /v1/quick can use it too.
import { MULTI_SUFFIX, baseDomain, platformKind, platformSuffix } from "./domain.js";
import { isIP } from "./net.js";

// Brands that phishing kits impersonate most. `official`: registrable domains the brand owns (a host on one of
// them, or a subdomain of one, is never flagged). `tokens`: words that name the brand in a hostname. Tokens of
// 6+ characters also match inside a longer word ("paypalsecure"); shorter ones and those marked `exact` only
// match as a whole word between dots/hyphens/digits, which keeps "pineapple", "purchase" or "amazonas" from matching.
// Very short or generic names (aws, fb, qq, jd) are left out: they appear in too many unrelated hostnames.
export const BRANDS = [
  { name: "PayPal", tokens: ["paypal"], official: ["paypal.com", "paypal.me", "paypalobjects.com", "paypal-community.com", "paypal-corp.com", "paypal.cn"] },
  { name: "Apple", tokens: ["apple", "appleid", "icloud", "itunes"], exact: ["apple"], official: ["apple.com", "icloud.com", "apple.news", "itunes.com", "cdn-apple.com", "apple.com.cn", "icloud.com.cn", "mzstatic.com", "me.com"] },
  { name: "Microsoft", tokens: ["microsoft", "office365", "microsoft365", "onedrive", "outlook", "hotmail", "sharepoint", "msonline"], exact: ["outlook"],
    official: ["microsoft.com", "live.com", "office.com", "office.net", "office365.com", "microsoft365.com", "microsoftonline.com", "outlook.com", "hotmail.com",
      "onedrive.com", "sharepoint.com", "msn.com", "azure.com", "windows.net", "windows.com", "bing.com", "skype.com", "xbox.com", "msftauth.net", "aka.ms", "microsoftedge.com"] },
  { name: "Google", tokens: ["google", "gmail", "googledocs", "googledrive"],
    official: ["google.com", "gmail.com", "youtube.com", "googleusercontent.com", "googleapis.com", "gstatic.com", "googlesource.com", "googlevideo.com",
      "google.cn", "withgoogle.com", "googleblog.com", "googledomains.com", "g.co", "goo.gl", "google"] },
  { name: "Amazon", tokens: ["amazon"], exact: ["amazon"],
    official: ["amazon.com", "amazonaws.com", "awsstatic.com", "aws.dev", "amazon.dev", "a2z.com", "media-amazon.com", "amazontrust.com", "primevideo.com", "amazon.cn", "amazonpay.com", "aws"] },
  { name: "Facebook", tokens: ["facebook"], official: ["facebook.com", "fb.com", "facebook.net", "fbcdn.net", "fb.me", "meta.com"] },
  { name: "Instagram", tokens: ["instagram"], official: ["instagram.com", "cdninstagram.com", "ig.me"] },
  { name: "WhatsApp", tokens: ["whatsapp"], official: ["whatsapp.com", "whatsapp.net", "wa.me"] },
  { name: "Netflix", tokens: ["netflix"], official: ["netflix.com", "netflix.net", "nflxext.com", "nflximg.net", "nflxvideo.net", "netflixtechblog.com"] },
  { name: "LinkedIn", tokens: ["linkedin"], official: ["linkedin.com", "licdn.com", "lnkd.in"] },
  { name: "X / Twitter", tokens: ["twitter"], official: ["twitter.com", "x.com", "t.co", "twimg.com"] },
  { name: "Steam", tokens: ["steampowered", "steamcommunity"], official: ["steampowered.com", "steamcommunity.com", "steamstatic.com", "steamgames.com", "steamusercontent.com"] },
  { name: "Discord", tokens: ["discord"], official: ["discord.com", "discord.gg", "discordapp.com", "discordapp.net", "discord.media", "discordstatus.com"] },
  { name: "Telegram", tokens: ["telegram"], official: ["telegram.org", "t.me", "telegram.me", "telegra.ph"] },
  { name: "Dropbox", tokens: ["dropbox"], official: ["dropbox.com", "dropboxusercontent.com", "dropboxstatic.com", "db.tt"] },
  { name: "DocuSign", tokens: ["docusign"], official: ["docusign.com", "docusign.net"] },
  { name: "Adobe", tokens: ["adobe"], exact: ["adobe"], official: ["adobe.com", "adobe.io", "adobelogin.com", "typekit.net", "adobecc.com"] },
  { name: "eBay", tokens: ["ebay"], exact: ["ebay"], official: ["ebay.com", "ebaystatic.com", "ebayimg.com", "ebay.us"] },
  { name: "Yahoo", tokens: ["yahoo"], exact: ["yahoo"], official: ["yahoo.com", "yimg.com", "yahoo.net", "yahooinc.com"] },
  { name: "GitHub", tokens: ["github"], exact: ["github"], official: ["github.com", "github.io", "githubusercontent.com", "githubassets.com", "github.dev", "githubstatus.com", "githubapp.com", "ghcr.io"] },
  { name: "Coinbase", tokens: ["coinbase"], official: ["coinbase.com", "cbhq.net", "coinbase.net"] },
  { name: "Binance", tokens: ["binance"], official: ["binance.com", "binance.us", "binance.info", "bnbstatic.com", "binance.org"] },
  { name: "MetaMask", tokens: ["metamask"], official: ["metamask.io", "consensys.io", "consensys.net"] },
  { name: "Chase", tokens: ["chase"], exact: ["chase"], official: ["chase.com", "jpmorganchase.com", "jpmorgan.com"] },
  { name: "Wells Fargo", tokens: ["wellsfargo"], official: ["wellsfargo.com", "wf.com"] },
  { name: "Bank of America", tokens: ["bankofamerica"], official: ["bankofamerica.com", "bofa.com", "mbna.com"] },
  { name: "HSBC", tokens: ["hsbc"], exact: ["hsbc"], official: ["hsbc.com", "hsbc.co.uk", "hsbc.com.hk", "hsbc.com.cn", "hsbcnet.com", "us.hsbc.com"] },
  { name: "American Express", tokens: ["americanexpress", "amex"], exact: ["amex"], official: ["americanexpress.com", "aexp.com", "aexp-static.com"] },
  { name: "USPS", tokens: ["usps"], exact: ["usps"], official: ["usps.com", "usps.gov"] },
  { name: "FedEx", tokens: ["fedex"], exact: ["fedex"], official: ["fedex.com"] },
  { name: "DHL", tokens: ["dhl"], exact: ["dhl"], official: ["dhl.com", "dhl.de", "dhl.cn", "dpdhl.com"] },
  { name: "Alipay", tokens: ["alipay", "zhifubao"], official: ["alipay.com", "alipay.cn", "alipayobjects.com", "alipay.hk", "antgroup.com"] },
  { name: "Taobao / Tmall", tokens: ["taobao", "tmall"], exact: ["tmall"], official: ["taobao.com", "tmall.com", "tmall.hk", "alicdn.com", "taobaocdn.com", "tbcdn.cn", "alibaba.com"] },
  { name: "Alibaba / Aliyun", tokens: ["alibaba", "aliyun", "alibabacloud"], official: ["alibaba.com", "alibabacloud.com", "aliyun.com", "alibaba-inc.com", "1688.com", "aliyuncs.com", "alicdn.com"] },
  { name: "JD.com", tokens: ["jingdong"], official: ["jd.com", "jd.hk", "360buy.com", "360buyimg.com", "jdpay.com"] },
  { name: "ICBC", tokens: ["icbc"], exact: ["icbc"], official: ["icbc.com.cn", "icbc.com", "icbc-ltd.com", "icbcasia.com"] },
    { name: "Bank of China", tokens: ["bankofchina"], official: ["boc.cn", "bankofchina.com", "bocgroup.com", "bochk.com"] },
  { name: "Agricultural Bank of China", tokens: ["abchina"], official: ["abchina.com", "abchina.com.cn"] },
  { name: "China Merchants Bank", tokens: ["cmbchina"], official: ["cmbchina.com", "cmbchina.cn", "cmbimg.com"] },
  { name: "UnionPay", tokens: ["unionpay"], official: ["unionpay.com", "95516.com", "unionpayintl.com", "chinaunionpay.com"] },
  { name: "WeChat / QQ", tokens: ["wechat", "weixin", "tencent"], official: ["qq.com", "wechat.com", "weixin.com", "tencent.com", "gtimg.cn", "qpic.cn", "weixinbridge.com", "tencent-cloud.com", "tencentcloud.com"] },
  { name: "China Railway 12306", tokens: ["12306"], exact: ["12306"], official: ["12306.cn", "12306.com"] },
  { name: "Pinduoduo", tokens: ["pinduoduo", "temu"], exact: ["temu"], official: ["pinduoduo.com", "yangkeduo.com", "temu.com", "pddpic.com"] },
  { name: "Douyin / TikTok", tokens: ["douyin", "tiktok", "bytedance"], official: ["douyin.com", "douyinstatic.com", "iesdouyin.com", "tiktok.com", "tiktokcdn.com", "bytedance.com", "byteimg.com"] },
  { name: "Baidu", tokens: ["baidu"], exact: ["baidu"], official: ["baidu.com", "bdstatic.com", "bdimg.com", "baidubce.com", "baidu.cn", "bcebos.com"] },
  { name: "China Mobile", tokens: ["chinamobile", "10086"], exact: ["10086"], official: ["10086.cn", "chinamobile.com", "chinamobileltd.com"] },
];

// TLDs with a long record of disproportionate abuse (Spamhaus, Interisle, APWG reports). Many honest sites use
// them too, so this is only a weak signal.
export const ABUSED_TLDS = new Set([
  "tk", "ml", "ga", "cf", "gq", "top", "xyz", "icu", "buzz", "cfd", "sbs", "bond", "cyou", "click", "rest", "monster", "lol",
  "quest", "zip", "mov", "country", "kim", "fit", "gdn", "loan", "men", "date", "racing", "bid", "stream",
  "download", "review", "accountant", "cricket", "science", "party", "faith", "trade", "webcam", "beauty", "hair", "skin",
  "makeup", "autos", "boats", "yachts", "homes", "motorcycles", "pw", "su", "cam",
]);

const tokenize = (s) => s.split(/[.\-_0-9]+/).filter(Boolean);
const covers = (domain, official) => domain === official || domain.endsWith("." + official);

// The label sequence before the public (or platform) suffix, e.g. "login.paypal.com.evil" for login.paypal.com.evil.xyz.
function prefixOf(host, platform) {
  const l = host.split(".");
  let n = 1;
  if (platform) n = platform.split(".").length;
  else if (l.length >= 3 && MULTI_SUFFIX.has(l.slice(-2).join("."))) n = 2;
  return l.slice(0, Math.max(l.length - n, 0)).join(".");
}

function brandMatch(brand, tokens) {
  for (const t of tokens) {
    for (const b of brand.tokens) {
      if (t === b) return b;
      if (b.length >= 6 && !(brand.exact || []).includes(b) && t.includes(b)) return b;
    }
  }
  return null;
}

// Returns { brand, official, where } or null. where: "embedded" (an official domain is spelled inside the host,
// e.g. paypal.com.verify-account.xyz), "domain" (the registrable domain names the brand, e.g. apple-support.net,
// paypal-login.pages.dev) or "subdomain" (only a subdomain does, e.g. apple.stackexchange.com).
export function brandImpersonation(host) {
  host = host.toLowerCase().replace(/\.$/, "");
  if (isIP(host)) return null;
  const bd = baseDomain(host);
  const platform = platformSuffix(host);
  const prefix = prefixOf(host, platform);
  if (!prefix) return null;
  const bdLabel = prefixOf(bd, platform).split(".").pop() || "";
  const dotted = "." + prefix.replace(/-/g, ".") + ".";
  for (const brand of BRANDS) {
    if (brand.official.some((o) => covers(bd, o))) continue;
    // A brand's own ccTLD sites (paypal.de, amazon.co.jp, apple.cn): the registrable label is exactly the brand.
    if (!platform && brand.tokens.includes(bdLabel)) continue;
    const embedded = brand.official.find((o) => o.includes(".") && dotted.includes("." + o + "."));
    if (embedded) return { brand: brand.name, official: brand.official[0], where: "embedded" };
    const inDomain = brandMatch(brand, tokenize(bdLabel));
    if (inDomain) return { brand: brand.name, official: brand.official[0], where: "domain" };
    const sub = prefix.slice(0, Math.max(prefix.length - bdLabel.length - 1, 0));
    if (sub && brandMatch(brand, tokenize(sub))) return { brand: brand.name, official: brand.official[0], where: "subdomain" };
  }
  return null;
}

// hostSignals = { ipHost, tld, abusedTld, subdomainDepth, platform: { suffix, kind } | null, brand: {…} | null }
export function hostSignals(host) {
  host = String(host || "").toLowerCase().replace(/\.$/, "");
  if (isIP(host)) return { ipHost: true, tld: null, abusedTld: false, subdomainDepth: 0, platform: null, brand: null };
  const tld = host.includes(".") ? host.split(".").pop() : null;
  const bd = baseDomain(host);
  const suffix = platformSuffix(host);
  const depth = Math.max(host.split(".").length - bd.split(".").length, 0);
  return {
    ipHost: false, tld, abusedTld: !!tld && ABUSED_TLDS.has(tld), subdomainDepth: depth,
    platform: suffix ? { suffix, kind: platformKind(suffix) } : null,
    brand: brandImpersonation(host),
  };
}
