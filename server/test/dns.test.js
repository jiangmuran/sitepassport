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

test("emailAudit adds MTA-STS, TLS-RPT and BIMI only when they apply", async () => {
  const { emailAudit } = await import("../src/dns.js");
  const real = globalThis.fetch;
  const asked = [];
  const zone = {
    "a.com/MX": [{ type: 15, data: "10 mx.a.com." }],
    "a.com/TXT": [{ type: 16, data: '"v=spf1 -all"' }],
    "_dmarc.a.com/TXT": [{ type: 16, data: '"v=DMARC1; p=reject"' }],
    "_mta-sts.a.com/TXT": [{ type: 16, data: '"v=STSv1; id=2024"' }],
    "_smtp._tls.a.com/TXT": [{ type: 16, data: '"v=TLSRPTv1; rua=mailto:t@a.com"' }],
    "default._bimi.a.com/TXT": [{ type: 16, data: '"v=BIMI1; l=https://a.com/logo.svg; a=https://a.com/vmc.pem"' }],
    "b.com/MX": [{ type: 15, data: "0 ." }],
    "b.com/TXT": [], "_dmarc.b.com/TXT": [{ type: 16, data: '"v=DMARC1; p=none"' }],
  };
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    if (u.hostname === "mta-sts.a.com") { asked.push("policy"); return new Response("version: STSv1\nmode: enforce\nmx: mx.a.com\nmax_age: 86400\n"); }
    const key = u.searchParams.get("name") + "/" + u.searchParams.get("type");
    asked.push(key);
    return Response.json({ Status: 0, Answer: zone[key] || [] });
  };
  try {
    const a = await emailAudit("a.com");
    assert.deepEqual(a.mtaSts, { record: "v=STSv1; id=2024", mode: "enforce", error: null });
    assert.equal(a.tlsRpt, "v=TLSRPTv1; rua=mailto:t@a.com");
    assert.deepEqual(a.bimi, { record: "v=BIMI1; l=https://a.com/logo.svg; a=https://a.com/vmc.pem", logo: "https://a.com/logo.svg", certificate: "https://a.com/vmc.pem" });
    asked.length = 0;
    const b = await emailAudit("b.com"); // null MX and p=none: no extra lookups
    assert.equal(b.mtaSts, null); assert.equal(b.tlsRpt, null); assert.equal(b.bimi, null);
    assert.deepEqual(asked.sort(), ["_dmarc.b.com/TXT", "b.com/MX", "b.com/TXT"]);
  } finally { globalThis.fetch = real; }
});
