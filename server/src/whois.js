// WHOIS fallback over TCP port 43 (needs cloudflare:sockets, so it lives apart from domain.js).
import { connect } from "cloudflare:sockets";
import { concat, td, te } from "./lib/bytes.js";
import { memo } from "./lib/memo.js";

async function whoisQuery(server, query, timeoutMs = 6000) {
  const sock = connect({ hostname: server, port: 43 });
  const deadline = Date.now() + timeoutMs;
  try {
    const w = sock.writable.getWriter();
    await w.write(te.encode(query + "\r\n"));
    w.releaseLock();
    const reader = sock.readable.getReader();
    const chunks = [];
    let total = 0;
    while (total < 64 * 1024) {
      const ms = deadline - Date.now();
      if (ms <= 0) break;
      let timer;
      const r = await Promise.race([reader.read(), new Promise((res) => { timer = setTimeout(() => res({ done: true }), ms); })]).finally(() => clearTimeout(timer));
      if (r.done) break;
      chunks.push(r.value); total += r.value.length;
    }
    return td.decode(concat(...chunks));
  } finally { try { sock.close(); } catch {} }
}

function whoisField(text, names) {
  for (const n of names) {
    // Accept both ASCII and full-width colons (some registries use the latter).
    const m = text.match(new RegExp("^\\s*(?:" + n + ")\\s*[:\\uff1a]\\s*(.+?)\\s*$", "mi"));
    if (m && m[1]) return m[1];
  }
  return null;
}
function toISO(s) {
  if (!s) return null;
  const d = new Date(s.replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)$/, "$1T$2Z"));
  return isNaN(d) ? s : d.toISOString();
}

async function whoisUncached(domain) {
  const tld = domain.split(".").pop();
  const iana = await whoisQuery("whois.iana.org", tld);
  const server = (iana.match(/^(?:refer|whois):\s*(\S+)/mi) || [])[1];
  if (!server) return null;
  const text = await whoisQuery(server, domain);
  if (!text || /no match|not found|no data found|no entries found/i.test(text.slice(0, 500))) return null;
  return {
    source: "WHOIS (" + server + ")",
    registered: toISO(whoisField(text, ["Creation Date", "Registration Time", "Registration Date", "Created", "created", "Registered on", "Domain Registration Date", "Record created"])),
    expires: toISO(whoisField(text, ["Registry Expiry Date", "Expiration Time", "Expiration Date", "Expiry Date", "Registrar Registration Expiration Date", "paid-till", "expires"])),
    updated: toISO(whoisField(text, ["Updated Date", "Last Modified", "changed", "last-update"])),
    registrar: whoisField(text, ["Sponsoring Registrar", "Registrar", "registrar"]),
    status: [], nameservers: [], dnssecSigned: null,
  };
}

// WHOIS is memoized for 24 h per registrable domain.
export const whoisDomain = (domain) => memo(`whois/${domain}`, 86400, () => whoisUncached(domain).catch(() => null));
