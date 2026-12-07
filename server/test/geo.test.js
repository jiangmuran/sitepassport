import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { parse, geoChain, geoProvider, lookupGeo, _resetCooldowns } from "../src/geo.js";

const realFetch = globalThis.fetch;
beforeEach(() => _resetCooldowns());
afterEach(() => { globalThis.fetch = realFetch; });

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const GEOJS = { country_code: "US", country: "United States", region: "Arizona", city: "Phoenix", asn: 8075, organization_name: "Microsoft Corporation" };

test("geoChain: default, explicit lists, aliases, ipinfo needs a token", () => {
  assert.deepEqual(geoChain({}), ["ip-api", "geojs", "ripe"]);
  assert.deepEqual(geoChain({ IPINFO_TOKEN: "x" }), ["ip-api", "geojs", "ipinfo", "ripe"]);
  assert.deepEqual(geoChain({ GEO_PROVIDER: "none" }), []);
  assert.deepEqual(geoChain({ GEO_PROVIDER: "ip-api" }), ["ip-api"]); // legacy single value
  assert.deepEqual(geoChain({ GEO_PROVIDER: "ipinfo" }), []); // no token
  assert.deepEqual(geoChain({ GEO_PROVIDER: "ripestat, geojs.io, bogus, geojs" }), ["ripe", "geojs"]);
  assert.equal(geoProvider({ GEO_PROVIDER: "geojs,ripe" }), "geojs+ripe");
  assert.equal(geoProvider({ GEO_PROVIDER: "none" }), "none");
});

test("parsers normalize every source", () => {
  const a = parse["ip-api"]({ status: "success", countryCode: "us", country: "United States", regionName: "Arizona", city: "Phoenix", isp: "Microsoft", org: "Azure", as: "AS8075 Microsoft", hosting: true });
  assert.equal(a.geo.countryCode, "US"); assert.equal(a.asn, 8075); assert.equal(a.geo.hosting, true);
  assert.equal(parse["ip-api"]({ status: "fail" }), null);
  const g = parse.geojs(GEOJS);
  assert.equal(g.geo.city, "Phoenix"); assert.equal(g.asn, 8075); assert.equal(g.geo.hosting, null);
  const r = parse.ripe({ status: "ok", data: { located_resources: [{ locations: [{ country: "US", city: "" }] }] } });
  assert.equal(r.geo.countryCode, "US"); assert.equal(r.geo.city, null);
  assert.equal(parse.ripe({ status: "ok", data: { located_resources: [] } }), null);
  const w = parse.ipwhois({ success: true, country_code: "DE", country: "Germany", city: "Berlin", connection: { asn: 3320, isp: "DTAG" } });
  assert.equal(w.asn, 3320); assert.equal(w.geo.isp, "DTAG");
  assert.equal(parse.ipinfo({ country_code: "JP", asn: "AS2497", as_name: "IIJ" }).asn, 2497);
  assert.equal(parse.geojs(null), null);
});

test("falls back to the next source, and skips a rate-limited one until its window resets", async () => {
  const hits = [];
  globalThis.fetch = async (u) => {
    const host = new URL(u).hostname; hits.push(host);
    if (host === "ip-api.com") return json({ status: "fail" }, 429, { "x-ttl": "30" });
    if (host === "get.geojs.io") return json(GEOJS);
    throw new Error("unexpected " + host);
  };
  const r1 = await lookupGeo("20.172.24.160", {});
  assert.equal(r1.geo.source, "geojs.io");
  assert.deepEqual(hits, ["ip-api.com", "get.geojs.io"]);
  hits.length = 0;
  await lookupGeo("20.172.24.160", {});
  assert.deepEqual(hits, ["get.geojs.io"]); // ip-api is cooling down
});

test("quota header X-Rl: 0 cools a source even on success", async () => {
  const hits = [];
  globalThis.fetch = async (u) => {
    const host = new URL(u).hostname; hits.push(host);
    if (host === "ip-api.com") return json({ status: "success", countryCode: "US", country: "United States" }, 200, { "x-rl": "0", "x-ttl": "40" });
    return json(GEOJS);
  };
  assert.equal((await lookupGeo("1.1.1.1", {})).geo.source, "ip-api.com");
  assert.equal((await lookupGeo("1.1.1.1", {})).geo.source, "geojs.io");
  assert.deepEqual(hits, ["ip-api.com", "get.geojs.io"]);
});

test("all sources failing yields no geo; none skips fetching", async () => {
  let n = 0;
  globalThis.fetch = async () => { n++; throw new Error("down"); };
  assert.deepEqual(await lookupGeo("8.8.8.8", {}), { geo: null, asn: null });
  assert.equal(n, 3);
  n = 0;
  assert.deepEqual(await lookupGeo("8.8.8.8", { GEO_PROVIDER: "none" }), { geo: null, asn: null });
  assert.equal(n, 0);
});
