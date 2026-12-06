import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSvcb } from "../src/dns.js";

test("parseSvcb presentation format", () => {
  const r = parseSvcb('1 . alpn="h3,h2" ipv4hint=104.16.1.1 ech=AEX+DQBB');
  assert.equal(r.priority, 1);
  assert.deepEqual(r.alpn, ["h3", "h2"]);
  assert.equal(r.ech, true);
  const n = parseSvcb("1 . alpn=h2");
  assert.deepEqual(n.alpn, ["h2"]);
  assert.equal(n.ech, false);
});

test("parseSvcb generic (RFC 3597) format", () => {
  // priority 1, target ".", alpn = ["h3","h2"], ech = 01 02
  const bytes = [0, 1, 0, 0, 1, 0, 6, 2, 0x68, 0x33, 2, 0x68, 0x32, 0, 5, 0, 2, 1, 2];
  const hex = bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
  const r = parseSvcb(`\\# ${bytes.length} ${hex.slice(0, 10)} ${hex.slice(10)}`);
  assert.equal(r.priority, 1);
  assert.deepEqual(r.alpn, ["h3", "h2"]);
  assert.equal(r.ech, true);
});
