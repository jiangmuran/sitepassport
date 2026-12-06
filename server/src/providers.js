// Known network operators by ASN, and CDN detection from response headers.
export const PROVIDERS = {
  13335: "Cloudflare", 16509: "Amazon AWS", 14618: "Amazon AWS", 15169: "Google", 396982: "Google Cloud", 8075: "Microsoft Azure",
  20940: "Akamai", 16625: "Akamai", 63949: "Akamai (Linode)", 54113: "Fastly", 37963: "Alibaba Cloud", 45102: "Alibaba Cloud",
  45090: "Tencent Cloud", 132203: "Tencent Cloud", 55990: "Huawei Cloud", 38365: "Baidu", 55967: "Baidu",
  4134: "China Telecom", 4812: "China Telecom", 4809: "China Telecom CN2", 23764: "China Telecom Global",
  4837: "China Unicom", 4808: "China Unicom", 9929: "China Unicom", 9808: "China Mobile", 56040: "China Mobile",
  56041: "China Mobile", 56046: "China Mobile", 56047: "China Mobile", 4538: "CERNET (China Education Network)",
  14061: "DigitalOcean", 24940: "Hetzner", 16276: "OVH", 20473: "Vultr", 31898: "Oracle Cloud", 32934: "Meta",
  36459: "GitHub", 13238: "Yandex", 2914: "NTT", 3462: "Chunghwa Telecom", 135377: "UCloud", 59019: "Kingsoft Cloud",
};
export const CDN_ASNS = new Set([13335, 20940, 16625, 54113]);
export const CLOUD_ASNS = new Set([16509, 14618, 396982, 8075, 37963, 45102, 45090, 132203, 55990, 14061, 24940, 16276, 20473, 31898, 63949, 135377, 59019]);

// Classify an IP by ASN first, then by geo flags. Returns "cdn" | "cloud" | "hosting" | "mobile" | "isp" | null.
export function classify(asn, geo) {
  if (CDN_ASNS.has(asn)) return "cdn";
  if (CLOUD_ASNS.has(asn)) return "cloud";
  if (geo && geo.hosting) return "hosting";
  if (geo && geo.mobile) return "mobile";
  // Only call it an ISP when the geo provider actually reports hosting/mobile flags.
  if (geo && typeof geo.hosting === "boolean") return "isp";
  return null;
}

// Response headers inspected for CDN detection.
export const CDN_HEADER_KEYS = ["cf-ray", "x-amz-cf-id", "x-amz-cf-pop", "akamai-grn", "x-akamai-transformed", "x-fastly-request-id", "x-served-by", "via", "x-vercel-id",
  "x-nf-request-id", "x-github-request-id", "x-azure-ref", "x-msedge-ref", "eagleid", "x-swift-cachetime", "x-nws-log-uuid", "x-ws-request-id", "x-iinfo", "x-sucuri-id", "server"];

export function detectCdn(h) {
  const g = (k) => (h[k] || "").toLowerCase();
  if (h["cf-ray"]) return "Cloudflare";
  if (h["x-amz-cf-id"] || h["x-amz-cf-pop"]) return "Amazon CloudFront";
  if (h["akamai-grn"] || h["x-akamai-transformed"] || /akamai/.test(g("server"))) return "Akamai";
  if (h["x-fastly-request-id"] || (/^cache-/.test(g("x-served-by")) && /varnish/.test(g("via")))) return "Fastly";
  if (h["x-vercel-id"]) return "Vercel";
  if (h["x-nf-request-id"]) return "Netlify";
  if (h["x-github-request-id"] && /github/.test(g("server"))) return "GitHub Pages";
  if (h["x-azure-ref"] || h["x-msedge-ref"]) return "Azure Front Door";
  if (h["eagleid"] || h["x-swift-cachetime"]) return "Alibaba Cloud CDN";
  if (h["x-nws-log-uuid"]) return "Tencent Cloud CDN";
  if (h["x-ws-request-id"]) return "Wangsu CDN";
  if (h["x-iinfo"]) return "Imperva";
  if (h["x-sucuri-id"]) return "Sucuri";
  return null;
}
