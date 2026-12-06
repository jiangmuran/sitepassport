import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseCert, hostMatches } from "../src/x509.js";

// Fixture generated once with an openssl config containing
//   [dn] CN=test.example.com, O=SitePassport Test, C=US
//   [ext] subjectAltName=DNS:test.example.com,DNS:*.wild.example.com,IP:192.0.2.1
//         basicConstraints=critical,CA:FALSE  certificatePolicies=2.23.140.1.2.1
// openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 3650 -set_serial 0x1234 \
//   -config san.cnf -outform DER -out test/fixtures/ec-p256.der
const der = new Uint8Array(await readFile(new URL("./fixtures/ec-p256.der", import.meta.url)));

test("parses the fixture certificate", async () => {
  const c = await parseCert(der);
  assert.deepEqual(c.subject, { CN: "test.example.com", O: "SitePassport Test", C: "US" });
  assert.deepEqual(c.issuer, c.subject);
  assert.equal(c.selfIssued, true);
  assert.equal(c.serial, "1234");
  assert.deepEqual(c.san, ["test.example.com", "*.wild.example.com"]);
  assert.deepEqual(c.ipSan, ["192.0.2.1"]);
  assert.deepEqual(c.key, { type: "ECDSA", curve: "P-256", bits: 256 });
  assert.equal(c.signatureAlgorithm, "ecdsaWithSHA256");
  assert.equal(c.validation, "DV");
  assert.equal(c.isCA, false);
  assert.ok(c.notAfter instanceof Date);
  assert.equal(c.notAfter.toISOString(), "2036-12-03T16:15:26.000Z");
  assert.ok(c.notBefore < c.notAfter);
  assert.equal(c.sha256, "42:FB:88:39:AF:1D:AE:4F:67:F2:70:19:3B:99:86:01:57:C4:CC:6E:52:5E:FC:D5:60:65:32:A2:DF:E2:FC:77");
  assert.match(c.spkiSha256, /^[A-Za-z0-9+/]{43}=$/);
});

test("hostMatches incl. wildcard and IP", async () => {
  const c = await parseCert(der);
  assert.ok(hostMatches("test.example.com", c));
  assert.ok(hostMatches("TEST.example.com.", c));
  assert.ok(hostMatches("a.wild.example.com", c));
  assert.ok(!hostMatches("wild.example.com", c));
  assert.ok(!hostMatches("a.b.wild.example.com", c));
  assert.ok(!hostMatches("example.com", c));
  assert.ok(hostMatches("192.0.2.1", c));
  assert.ok(!hostMatches("192.0.2.2", c));
  // CN fallback when there is no SAN
  assert.ok(hostMatches("cn.example", { san: [], ipSan: [], subject: { CN: "cn.example" } }));
});
