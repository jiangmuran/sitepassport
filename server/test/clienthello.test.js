import { test } from "node:test";
import assert from "node:assert/strict";
import { buildClientHello } from "../src/tls/clienthello.js";
import { Reader, td } from "../src/lib/bytes.js";
import { TLS12, TLS13, TLS13_SUITES, MODERN12, QUICK_GROUPS } from "../src/tls/constants.js";

function parse(record) {
  const r = new Reader(record);
  const rec = { type: r.u8(), version: r.u16(), len: r.u16() };
  assert.equal(rec.len, record.length - 5);
  const hsType = r.u8(), hsLen = r.u24();
  assert.equal(hsType, 1);
  assert.equal(hsLen, record.length - 9);
  const legacy = r.u16(); r.bytes(32); const sid = r.v8();
  const suites = r.v16(); const comp = r.v8();
  const exts = {};
  const er = new Reader(r.v16());
  while (er.left() > 0) { const t = er.u16(); exts[t] = er.v16(); }
  assert.equal(r.left(), 0);
  return { rec, legacy, sid, suites, comp, exts, hsLen };
}

test("ClientHello structure, SNI and supported_versions", () => {
  const ch = buildClientHello({ host: "example.com", versions: [TLS13, TLS12], suites: [...TLS13_SUITES, ...MODERN12], groups: QUICK_GROUPS, keyShares: [{ group: 0x001d, pub: new Uint8Array(32).fill(7) }] });
  const p = parse(ch.record);
  assert.equal(p.rec.type, 22);
  assert.equal(p.rec.version, 0x0301);
  assert.equal(p.legacy, 0x0303);
  assert.equal(p.sid.length, 32);
  assert.equal(p.suites.length, 2 * (2 + MODERN12.length));
  assert.deepEqual([...p.comp], [0]);
  // SNI
  const sni = new Reader(p.exts[0x0000]);
  const list = new Reader(sni.v16());
  assert.equal(list.u8(), 0);
  assert.equal(td.decode(list.v16()), "example.com");
  // supported_versions
  assert.deepEqual([...p.exts[0x002b]], [4, 0x03, 0x04, 0x03, 0x03]);
  // key_share: one x25519 share of 32 bytes
  const ks = new Reader(p.exts[0x0033]); const ksl = new Reader(ks.v16());
  assert.equal(ksl.u16(), 0x001d); assert.equal(ksl.v16().length, 32);
  // supported_groups starts with X25519MLKEM768
  assert.equal((p.exts[0x000a][2] << 8) | p.exts[0x000a][3], 0x11ec);
  assert.deepEqual(ch.handshake, ch.record.subarray(5));
});

test("ClientHello padding avoids 256..511 byte handshakes", () => {
  for (const host of ["a.io", "example.com", "x".repeat(60) + ".com"]) {
    const ch = buildClientHello({ host, legacyVersion: TLS12, suites: MODERN12 });
    const p = parse(ch.record);
    assert.ok(ch.handshake.length <= 0xff || ch.handshake.length >= 0x200, `len ${ch.handshake.length}`);
    assert.ok(p.exts[0x0000]);
    assert.equal(p.exts[0x002b], undefined); // no supported_versions without `versions`
  }
});

test("no SNI for IP literals", () => {
  const p = parse(buildClientHello({ host: "192.0.2.1", suites: MODERN12 }).record);
  assert.equal(p.exts[0x0000], undefined);
});
