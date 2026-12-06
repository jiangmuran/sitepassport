// One handshake probe over a raw TCP socket. This is the only TLS file that needs cloudflare:sockets.
import { connect } from "cloudflare:sockets";
import { concat, errMsg, Reader, td } from "../lib/bytes.js";
import { ALERTS, TLS13, groupName, kxOf, suiteName, vname } from "./constants.js";
import { buildClientHello } from "./clienthello.js";
import { HandshakeBuffer, RecordStream, countSctList, parseCertificateList, parseServerHello } from "./records.js";
import { decryptRecord, handshakeKeys, sharedSecret } from "./keys.js";

// opts: { legacyVersion, versions, suites, groups, keyShares, wantCert }
export async function probe(host, port, opts, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  let sock;
  const out = { ok: false };
  try {
    sock = connect({ hostname: host, port });
    let timer;
    await Promise.race([sock.opened, new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("connect timeout")), timeoutMs); })]).finally(() => clearTimeout(timer));
  } catch (e) {
    out.error = errMsg(e);
    out.connectFailed = true;
    if (/cannot connect to the specified address|proxy request failed/i.test(out.error)) out.blocked = true;
    try { sock && sock.close(); } catch {}
    return out;
  }
  try {
    const shares = opts.keyShares || [];
    const ch = buildClientHello({ host, ...opts, keyShares: shares });
    const writer = sock.writable.getWriter();
    await writer.write(ch.record);
    writer.releaseLock();
    const rs = new RecordStream(sock.readable);
    const hb = new HandshakeBuffer();
    let keys = null, sh = null, shRaw = null;
    const ehb = new HandshakeBuffer();
    for (let n = 0; n < 200; n++) {
      const rec = await rs.record(deadline);
      if (rec.type === 21) {
        const desc = rec.body[1];
        if (keys) { out.note = "alert after handshake start"; break; }
        out.alert = ALERTS[desc] || String(desc);
        return out;
      }
      if (rec.type === 20) continue; // ChangeCipherSpec (middlebox compatibility mode)
      if (rec.type === 23 && keys) {
        const inner = await decryptRecord(keys, rec);
        if (inner.type !== 22) continue;
        ehb.push(inner.data);
        for (const m of ehb.messages()) {
          if (m.type === 8) { // EncryptedExtensions
            const er = new Reader(m.body); const lr = new Reader(er.v16());
            while (lr.left() >= 4) { const t = lr.u16(), d = lr.v16(); if (t === 0x0010 && d.length > 3) out.alpn = td.decode(d.subarray(3, 3 + d[2])); }
          } else if (m.type === 11) {
            const cl = parseCertificateList(m.body, true);
            out.certs = cl.certs; out.ocspStapled = cl.ocspStapled; out.sctViaTls = cl.sctViaTls;
            return out;
          }
        }
        continue;
      }
      if (rec.type !== 22) continue;
      hb.push(rec.body);
      for (const m of hb.messages()) {
        if (m.type === 2) {
          sh = parseServerHello(m.body); shRaw = m.raw;
          out.ok = true;
          out.version = sh.version; out.versionName = vname(sh.version);
          out.suite = sh.suite; out.suiteName = suiteName(sh.suite); out.kx = kxOf(sh.version, sh.suite);
          out.hrr = sh.hrr;
          if (sh.hrr) { out.selectedGroup = sh.selectedGroup; out.groupName = groupName(sh.selectedGroup); return out; }
          if (sh.keyShareGroup) { out.group = sh.keyShareGroup; out.groupName = groupName(sh.keyShareGroup); }
          if (sh.alpn) out.alpn = sh.alpn;
          out.secureRenegotiation = 0xff01 in sh.ext;
          out.extendedMasterSecret = 0x0017 in sh.ext;
          if (sh.ext[0x0012]) out.sctViaTls = countSctList(sh.ext[0x0012]);
          if (!opts.wantCert) return out;
          if (sh.version === TLS13) {
            const share = shares.find((s) => s.group === sh.keyShareGroup);
            if (!share || !sh.keyShare) { out.note = "no usable key share"; return out; }
            if (![0x1301, 0x1302].includes(sh.suite)) { out.note = "cipher not decryptable"; return out; }
            const shared = await sharedSecret(share, sh.keyShare);
            keys = await handshakeKeys(sh.suite, shared, concat(ch.handshake, shRaw));
          }
        } else if (m.type === 11 && sh && sh.version !== TLS13) {
          const cl = parseCertificateList(m.body, false);
          out.certs = cl.certs;
        } else if (m.type === 22) {
          out.ocspStapled = true; // CertificateStatus (TLS 1.2)
        } else if (m.type === 12 && sh) { // ServerKeyExchange
          const r = new Reader(m.body);
          if (out.kx === "ECDHE" && r.u8() === 3) { out.group = r.u16(); out.groupName = groupName(out.group); }
          else if (out.kx === "DHE") { const p = r.v16(); let i = 0; while (i < p.length && p[i] === 0) i++; out.dhBits = (p.length - i) * 8; }
        } else if (m.type === 14) {
          return out; // ServerHelloDone
        }
      }
    }
    return out;
  } catch (e) {
    if (!out.ok) out.error = errMsg(e);
    else out.note = errMsg(e);
    return out;
  } finally {
    try { sock.close(); } catch {}
  }
}
