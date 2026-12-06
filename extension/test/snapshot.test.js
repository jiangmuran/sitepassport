import { test } from "node:test";
import assert from "node:assert/strict";
import { snapshotFromQuick, snapshotFromAudit, diffSnapshots, mergeSnapshot, observe, visibleChange, shouldNotify, upsertLRU, CHANGE_SHOW_MS } from "../src/shared/snapshot.js";

const quick = (o = {}) => ({
  host: "example.com", port: 443,
  tls: { status: "ok", version: o.tls || "TLS 1.3" },
  server: { ip: o.ip || "93.184.216.34", asn: o.asn ?? 15133, asName: "EDGECAST", provider: o.provider || "Edgio", countryCode: o.cc || "US", source: o.src || "dns" },
  domain: null,
});
const audit = (issuer, sha = "AA", serial = "01") => ({ grade: "A", certificate: { issuer: { O: issuer, CN: issuer + " R1" }, sha256: sha, serial, notAfter: "2027-03-01T00:00:00Z" } });
const notable = (items) => items.filter((i) => i.notable).map((i) => i.field);

// Build a record the way the service worker does: quick first, then the audit's certificate.
function seen(q, a, visits = 1) {
  let r;
  for (let i = 0; i < visits; i++) r = observe(r, snapshotFromQuick(q), 1000 + i).record;
  if (a) r = observe(r, snapshotFromAudit(a), 2000).record;
  return r;
}

test("snapshots are compact and only hold what was observed", () => {
  assert.deepEqual(snapshotFromQuick(quick()), { tls: "TLS 1.3", ip: "93.184.216.34", asn: 15133, net: "Edgio", cc: "US", src: "dns" });
  assert.deepEqual(snapshotFromQuick({ tls: { status: "cloudflare" }, server: null }), { tls: "TLS 1.3" });
  assert.deepEqual(snapshotFromQuick({ tls: { status: "failed", version: null }, server: null }), {});
  assert.equal(snapshotFromQuick({ error: { code: "network" } }), null);
  assert.deepEqual(snapshotFromAudit(audit("Let's Encrypt")), { issuer: "Let's Encrypt", fp: "AA", serial: "01", exp: "2027-03-01T00:00:00Z" });
  assert.equal(snapshotFromAudit({ grade: "F", certificate: null }), null);
});

test("first visit has nothing to compare", () => {
  const r = observe(undefined, snapshotFromQuick(quick()), 1);
  assert.deepEqual(r.items, []);
  assert.equal(r.record.visits, 1);
  assert.equal(r.record.change, undefined);
});

test("a new certificate issuer is notable", () => {
  const prev = seen(quick(), audit("Let's Encrypt"));
  const items = diffSnapshots(prev, snapshotFromAudit(audit("Totally Legit CA", "BB", "02")));
  assert.deepEqual(notable(items), ["issuer"]);
  assert.equal(items[0].from, "Let's Encrypt");
  assert.equal(items[0].to, "Totally Legit CA");
});

test("renewal by the same issuer is not notable", () => {
  const prev = seen(quick(), audit("Let's Encrypt", "AA", "01"));
  const items = diffSnapshots(prev, snapshotFromAudit(audit("Let's Encrypt", "BB", "02")));
  assert.deepEqual(items.map((i) => i.field), ["cert"]);
  assert.deepEqual(notable(items), []);
  // Issuer names are compared case-insensitively.
  assert.deepEqual(diffSnapshots(prev, { issuer: "let's encrypt" }), []);
});

test("an IP change inside the same network is not notable", () => {
  const prev = seen(quick());
  const items = diffSnapshots(prev, snapshotFromQuick(quick({ ip: "93.184.216.99" })));
  assert.deepEqual(items.map((i) => i.field), ["ip"]);
  assert.deepEqual(notable(items), []);
});

test("country and network changes are notable; the IP is folded into the network change", () => {
  const prev = seen(quick());
  const items = diffSnapshots(prev, snapshotFromQuick(quick({ ip: "5.6.7.8", asn: 9009, provider: "M247", cc: "RO" })));
  assert.deepEqual(notable(items).sort(), ["asn", "country"]);
  assert.ok(!items.some((i) => i.field === "ip"));
  const asn = items.find((i) => i.field === "asn");
  assert.equal(asn.fromNet, "Edgio");
  assert.equal(asn.toNet, "M247");
});

test("TLS downgrade is notable, upgrade is not", () => {
  const prev = seen(quick({ tls: "TLS 1.3" }));
  assert.deepEqual(notable(diffSnapshots(prev, { tls: "TLS 1.2" })), ["tls"]);
  const prev12 = seen(quick({ tls: "TLS 1.2" }));
  const up = diffSnapshots(prev12, { tls: "TLS 1.3" });
  assert.deepEqual(up.map((i) => i.field), ["tlsUp"]);
  assert.deepEqual(notable(up), []);
});

test("values seen before for the same site are not news (multi-CDN flip-flop)", () => {
  let r = seen(quick({ asn: 13335, provider: "Cloudflare", cc: "US" }));
  r = observe(r, snapshotFromQuick(quick({ asn: 16509, provider: "Amazon", cc: "DE" })), 5000).record;
  assert.ok(r.change, "first switch is notable");
  const back = observe(r, snapshotFromQuick(quick({ asn: 13335, provider: "Cloudflare", cc: "US" })), 6000);
  assert.deepEqual(back.notable, []);
  assert.deepEqual(back.items.map((i) => i.field).sort(), ["asn", "country"]);
});

test("missing fields on either side are not compared", () => {
  const prev = seen(quick());
  assert.deepEqual(diffSnapshots(prev, { issuer: "Let's Encrypt" }), []);
  assert.deepEqual(diffSnapshots(prev, {}), []);
  assert.deepEqual(diffSnapshots({ tls: "TLS 1.3" }, { tls: "TLS 9" }), []);
});

test("merge keeps old fields, counts visits and remembers values", () => {
  let r = mergeSnapshot(undefined, { cc: "US", asn: 1 }, 10);
  r = mergeSnapshot(r, { cc: "DE" }, 20);
  r = mergeSnapshot(r, { issuer: "X" }, 30, "watch");
  assert.equal(r.asn, 1);
  assert.equal(r.cc, "DE");
  assert.equal(r.visits, 2, "background rechecks don't count as visits");
  assert.equal(r.first, 10);
  assert.equal(r.seen, 30);
  assert.deepEqual(r.known.cc, ["DE", "US"]);
  for (let i = 0; i < 10; i++) r = mergeSnapshot(r, { cc: "C" + i }, 40 + i);
  assert.equal(r.known.cc.length, 4);
});

test("observe records the change; visibleChange hides dismissed and stale ones", () => {
  const prev = seen(quick(), null, 3);
  const { record, notable: n } = observe(prev, snapshotFromQuick(quick({ cc: "RU", asn: 12389, provider: "Rostelecom" })), 100000);
  assert.equal(n.length, 2);
  assert.equal(record.change.at, 100000);
  assert.ok(visibleChange(record, 100000 + 1000));
  assert.equal(visibleChange(record, 100000 + CHANGE_SHOW_MS + 1), null);
  assert.equal(visibleChange({ ...record, change: { ...record.change, dismissed: true } }, 100001), null);
  // A later quiet visit keeps the change on record.
  const later = observe(record, snapshotFromQuick(quick({ cc: "RU", asn: 12389, provider: "Rostelecom" })), 100500);
  assert.equal(later.record.change.at, 100000);
});

test("notification policy: issuer/country on sites visited 3+ times, anything notable on watched sites", () => {
  const issuer = [{ field: "issuer", notable: true }];
  const asn = [{ field: "asn", notable: true }];
  assert.equal(shouldNotify(issuer, 3), true);
  assert.equal(shouldNotify(issuer, 2), false);
  assert.equal(shouldNotify([{ field: "country", notable: true }], 5), true);
  assert.equal(shouldNotify(asn, 10), false);
  assert.equal(shouldNotify(asn, 1, true), true);
  assert.equal(shouldNotify([], 10, true), false);
});

test("LRU keeps at most max hosts and evicts the least recently seen", () => {
  let m = {};
  for (let i = 0; i < 6; i++) m = upsertLRU(m, "h" + i + ":443", { seen: i }, 5);
  assert.equal(Object.keys(m).length, 5);
  assert.ok(!("h0:443" in m));
  // Touching h1 protects it; h2 goes next.
  m = upsertLRU(m, "h1:443", { seen: 100 }, 5);
  m = upsertLRU(m, "new:443", { seen: 101 }, 5);
  assert.ok("h1:443" in m);
  assert.ok(!("h2:443" in m));
  assert.equal(Object.keys(m).length, 5);
});

test("network differences between the browser's IP and a DNS lookup are shown but not notable", () => {
  const prev = seen(quick({ src: "browser", cc: "HK", asn: 20940, provider: "Akamai" }));
  const items = diffSnapshots(prev, snapshotFromQuick(quick({ src: "dns", cc: "US", asn: 16625, provider: "Akamai" })));
  assert.deepEqual(items.map((i) => i.field).sort(), ["asn", "country"]);
  assert.deepEqual(notable(items), []);
});

test("changes found by the quick check and the audit of one visit are merged", () => {
  const prev = seen(quick(), audit("Let's Encrypt"), 3);
  const q = observe(prev, snapshotFromQuick(quick({ cc: "RU", asn: 12389, provider: "Rostelecom" })), 10000);
  const a = observe(q.record, snapshotFromAudit(audit("Unknown CA", "BB", "02")), 15000);
  assert.deepEqual(a.record.change.items.map((i) => i.field).sort(), ["asn", "country", "issuer"]);
  // ...but not with an old or dismissed one.
  const old = observe({ ...q.record, change: { ...q.record.change, dismissed: true } }, snapshotFromAudit(audit("Unknown CA", "BB", "02")), 15000);
  assert.deepEqual(old.record.change.items.map((i) => i.field), ["issuer"]);
});
