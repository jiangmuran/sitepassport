// TLS record reading and handshake message parsing.
import { concat, hex, rd16, rd24, Reader, td } from "../lib/bytes.js";
import { HRR_RANDOM } from "./constants.js";

export class RecordStream {
  constructor(readable) { this.reader = readable.getReader(); this.chunks = []; this.len = 0; this.total = 0; }
  async fill(n, deadline) {
    while (this.len < n) {
      const ms = deadline - Date.now();
      if (ms <= 0) throw new Error("timeout");
      let timer;
      const r = await Promise.race([
        this.reader.read(),
        new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), ms); }),
      ]).finally(() => clearTimeout(timer));
      if (r.done) throw new Error("connection closed by server");
      this.chunks.push(r.value); this.len += r.value.length; this.total += r.value.length;
      if (this.total > 512 * 1024) throw new Error("too much data");
    }
  }
  take(n) {
    const all = this.chunks.length === 1 ? this.chunks[0] : concat(...this.chunks);
    const out = all.slice(0, n);
    const rest = all.subarray(n);
    this.chunks = rest.length ? [rest] : []; this.len = rest.length;
    return out;
  }
  async record(deadline) {
    await this.fill(5, deadline);
    const head = this.take(5);
    const type = head[0], len = rd16(head, 3);
    if (len > 18432 + 256) throw new Error("bad record length");
    if (![20, 21, 22, 23].includes(type)) throw new Error("not a TLS server");
    await this.fill(len, deadline);
    return { type, version: rd16(head, 1), header: head, body: this.take(len) };
  }
}

// Reassembles handshake messages that span several records on one connection.
export class HandshakeBuffer {
  constructor() { this.buf = new Uint8Array(0); }
  push(b) { this.buf = concat(this.buf, b); }
  *messages() {
    while (this.buf.length >= 4) {
      const len = rd24(this.buf, 1);
      if (this.buf.length < 4 + len) return;
      const raw = this.buf.slice(0, 4 + len);
      this.buf = this.buf.slice(4 + len);
      yield { type: raw[0], body: raw.subarray(4), raw };
    }
  }
}

export function parseServerHello(body) {
  const r = new Reader(body);
  const legacy = r.u16();
  const random = r.bytes(32);
  r.v8(); // session id
  const suite = r.u16();
  r.u8(); // compression
  const sh = { legacyVersion: legacy, version: legacy, suite, hrr: hex(random) === HRR_RANDOM, ext: {} };
  if (r.left() >= 2) {
    const er = new Reader(r.v16());
    while (er.left() >= 4) {
      const type = er.u16(), data = er.v16();
      sh.ext[type] = data;
      if (type === 0x002b && data.length === 2) sh.version = rd16(data, 0);
      if (type === 0x0033) {
        if (data.length === 2) sh.selectedGroup = rd16(data, 0);          // HelloRetryRequest
        else if (data.length >= 4) { sh.keyShareGroup = rd16(data, 0); sh.keyShare = data.slice(4, 4 + rd16(data, 2)); }
      }
      if (type === 0x0010 && data.length > 3) sh.alpn = td.decode(data.subarray(3, 3 + data[2]));
    }
  }
  return sh;
}

export function parseCertificateList(body, tls13) {
  const r = new Reader(body);
  if (tls13) r.v8(); // certificate_request_context
  const lr = new Reader(r.v24());
  const certs = [];
  let ocspStapled = false, sctViaTls = 0;
  while (lr.left() > 0) {
    certs.push(lr.v24().slice());
    if (tls13) {
      const er = new Reader(lr.v16());
      while (er.left() >= 4) {
        const t = er.u16(), d = er.v16();
        if (certs.length === 1 && t === 0x0005) ocspStapled = true;
        if (certs.length === 1 && t === 0x0012) sctViaTls = countSctList(d);
      }
    }
  }
  return { certs, ocspStapled, sctViaTls };
}

export function countSctList(d) {
  try {
    const r = new Reader(d);
    const lr = new Reader(r.v16());
    let n = 0;
    while (lr.left() >= 2) { lr.v16(); n++; }
    return n;
  } catch { return 0; }
}
