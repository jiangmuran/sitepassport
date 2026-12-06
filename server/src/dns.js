// DNS checks over DoH: A/AAAA, DNSSEC (AD bit), CAA, HTTPS RR (ECH), SPF and DMARC.
import { Reader, td } from "./lib/bytes.js";
import { answers, doh, txtJoin } from "./lib/doh.js";
import { inCloudflare } from "./net.js";

export function parseSvcb(data) {
  // Two formats: presentation `1 . alpn="h3,h2" ech=...` or generic RFC 3597 `\# len hex...`.
  const out = { alpn: [], ech: false, raw: data };
  if (data.startsWith("\\#")) {
    const h = data.split(/\s+/).slice(2).join("");
    const b = new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
    const r = new Reader(b);
    out.priority = r.u16();
    while (true) { const l = r.u8(); if (l === 0) break; r.bytes(l); } // target name
    while (r.left() >= 4) {
      const k = r.u16(), v = r.v16();
      if (k === 1) { const vr = new Reader(v); while (vr.left() > 0) out.alpn.push(td.decode(vr.v8())); }
      if (k === 5) out.ech = true;
    }
  } else {
    out.priority = Number(data.split(/\s+/)[0]);
    const a = data.match(/alpn="?([^"\s]+)"?/); if (a) out.alpn = a[1].split(",");
    out.ech = /\bech=/.test(data);
  }
  return out;
}

// A + AAAA only (used by /v1/quick).
export async function resolveHost(host) {
  const [a, aaaa] = await Promise.all([doh(host, "A"), doh(host, "AAAA")]);
  const ips = { a: answers(a, 1), aaaa: answers(aaaa, 28) };
  return { ...ips, behindCloudflare: [...ips.a, ...ips.aaaa].some(inCloudflare) };
}

export async function dnsAudit(host) {
  const out = { a: [], aaaa: [], dnssec: null, caa: null, https: null, behindCloudflare: false };
  const [a, aaaa, https] = await Promise.all([doh(host, "A"), doh(host, "AAAA"), doh(host, "HTTPS").catch(() => null)]);
  out.a = answers(a, 1); out.aaaa = answers(aaaa, 28);
  out.dnssec = !!a.AD;
  out.behindCloudflare = [...out.a, ...out.aaaa].some(inCloudflare);
  if (https) {
    const recs = answers(https, 65);
    if (recs.length) { try { const s = parseSvcb(recs[0]); out.https = { alpn: s.alpn, ech: s.ech }; } catch {} }
  }
  // CAA: walk up from the host name; the first level with records applies.
  const labels = host.split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    const name = labels.slice(i).join(".");
    const j = await doh(name, "CAA");
    const recs = answers(j, 257);
    if (recs.length) {
      const parsed = recs.map((d) => { const m = d.match(/^(\d+)\s+(\S+)\s+"?(.*?)"?$/); return m ? { flags: Number(m[1]), tag: m[2], value: m[3] } : { raw: d }; });
      out.caa = { at: name, records: parsed };
      break;
    }
  }
  return out;
}

export async function emailAudit(domain) {
  const [mx, txt, dmarc] = await Promise.all([doh(domain, "MX"), doh(domain, "TXT"), doh("_dmarc." + domain, "TXT")]);
  const spf = answers(txt, 16).map(txtJoin).find((t) => /^v=spf1\b/i.test(t)) || null;
  const dm = answers(dmarc, 16).map(txtJoin).find((t) => /^v=DMARC1\b/i.test(t)) || null;
  const policy = dm && (dm.match(/;\s*p=(\w+)/i) || [])[1];
  return { domain, mx: answers(mx, 15), spf, spfAll: spf ? (spf.match(/([~?+-]?)all\b/) || [null, null])[0] : null, dmarc: dm, dmarcPolicy: policy ? policy.toLowerCase() : null };
}
