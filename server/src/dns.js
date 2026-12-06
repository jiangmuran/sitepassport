// DNS checks over DoH: A/AAAA, DNSSEC (AD bit), CAA, HTTPS RR (ECH), SPF, DMARC, MTA-STS, TLS-RPT and BIMI.
import { Reader, errMsg, td } from "./lib/bytes.js";
import { UA } from "./version.js";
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

// MTA-STS policy file (RFC 8461 §3.2): "mode: enforce|testing|none". Returns { mode, error }.
export function parseMtaStsPolicy(text) {
  if (!/^\s*version:\s*STSv1\s*$/mi.test(text || "")) return { mode: null, error: "invalid policy" };
  const mode = ((text.match(/^\s*mode:\s*(\w+)\s*$/mi) || [])[1] || "").toLowerCase();
  return ["enforce", "testing", "none"].includes(mode) ? { mode, error: null } : { mode: null, error: "invalid policy" };
}

async function mtaStsPolicy(domain) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 5000);
  try {
    // RFC 8461: HTTPS GET without following redirects.
    const r = await fetch(`https://mta-sts.${domain}/.well-known/mta-sts.txt`, { redirect: "manual", headers: { "user-agent": UA }, signal: ac.signal });
    if (r.status !== 200) { try { await r.body?.cancel(); } catch {} return { mode: null, error: "HTTP " + r.status }; }
    return parseMtaStsPolicy((await r.text()).slice(0, 8192));
  } catch (e) { return { mode: null, error: errMsg(e) }; } finally { clearTimeout(timer); }
}

const firstTxt = (j, re) => answers(j, 16).map(txtJoin).find((t) => re.test(t)) || null;

export async function emailAudit(domain) {
  const [mx, txt, dmarc] = await Promise.all([doh(domain, "MX"), doh(domain, "TXT"), doh("_dmarc." + domain, "TXT")]);
  const spf = answers(txt, 16).map(txtJoin).find((t) => /^v=spf1\b/i.test(t)) || null;
  const dm = answers(dmarc, 16).map(txtJoin).find((t) => /^v=DMARC1\b/i.test(t)) || null;
  const policy = dm && (dm.match(/;\s*p=(\w+)/i) || [])[1];
  const out = { domain, mx: answers(mx, 15), spf, spfAll: spf ? (spf.match(/([~?+-]?)all\b/) || [null, null])[0] : null, dmarc: dm, dmarcPolicy: policy ? policy.toLowerCase() : null,
    mtaSts: null, tlsRpt: null, bimi: null };
  // Inbound-mail transport security only matters when the domain receives mail; BIMI needs an enforcing DMARC policy.
  const receives = out.mx.some((m) => !/^\d+\s+\.$/.test(m)); // "0 ." is a null MX (RFC 7505)
  const enforcing = out.dmarcPolicy === "quarantine" || out.dmarcPolicy === "reject";
  const [sts, rpt, bimi] = await Promise.all([
    receives ? doh("_mta-sts." + domain, "TXT").catch(() => null) : null,
    receives ? doh("_smtp._tls." + domain, "TXT").catch(() => null) : null,
    enforcing ? doh("default._bimi." + domain, "TXT").catch(() => null) : null,
  ]);
  const stsRec = sts && firstTxt(sts, /^v=STSv1\b/i);
  if (stsRec) out.mtaSts = { record: stsRec, ...(await mtaStsPolicy(domain)) };
  out.tlsRpt = (rpt && firstTxt(rpt, /^v=TLSRPTv1\b/i)) || null;
  const bimiRec = bimi && firstTxt(bimi, /^v=BIMI1\b/i);
  if (bimiRec) {
    const logo = ((bimiRec.match(/(?:^|;)\s*l=([^;\s]*)/i) || [])[1]) || null;
    const vmc = ((bimiRec.match(/(?:^|;)\s*a=([^;\s]*)/i) || [])[1]) || null;
    out.bimi = { record: bimiRec, logo, certificate: vmc };
  }
  return out;
}
