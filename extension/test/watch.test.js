import { test } from "node:test";
import assert from "node:assert/strict";
import { applyCheck, isDue, newEntry, gradeRank, WATCH_EVERY, RETRY_AFTER } from "../src/shared/watch.js";

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 6);
const cert = (days) => ({ notAfter: new Date(NOW + days * DAY + 3600000).toISOString() });
const ok = (grade = "A", days = 60) => ({ grade, score: 90, tls: { status: "ok" }, certificate: cert(days) });
const down = { grade: "F", score: 20, tls: { status: "failed", error: "connect timeout" }, certificate: null };
const base = () => newEntry("example.com", 443, NOW - 2 * DAY, ok("A"));
const kinds = (r) => r.alerts.map((a) => a.kind);

test("due about once a day, with a back-off after server errors", () => {
  assert.equal(isDue({ checkedAt: null }, NOW), true);
  assert.equal(isDue({ checkedAt: NOW - WATCH_EVERY + 1000 }, NOW), false);
  assert.equal(isDue({ checkedAt: NOW - WATCH_EVERY }, NOW), true);
  assert.equal(isDue({ checkedAt: NOW - 2 * DAY, triedAt: NOW - RETRY_AFTER / 2 }, NOW), false);
});

test("a healthy recheck updates the entry without alerts", () => {
  const r = applyCheck(base(), { audit: ok("A+", 80) }, NOW);
  assert.deepEqual(r.alerts, []);
  assert.equal(r.entry.grade, "A+");
  assert.equal(r.entry.checkedAt, NOW);
  assert.equal(r.entry.fails, 0);
});

test("grade drop alerts", () => {
  const r = applyCheck(base(), { audit: ok("C") }, NOW);
  assert.deepEqual(kinds(r), ["grade"]);
  assert.deepEqual(r.alerts[0].params, { from: "A", to: "C" });
  assert.ok(gradeRank("A+") > gradeRank("A") && gradeRank("D") > gradeRank("F"));
});

test("certificate expiring within 14 days alerts once per certificate", () => {
  const r1 = applyCheck(base(), { audit: ok("A", 10) }, NOW);
  assert.deepEqual(kinds(r1), ["expiring"]);
  assert.equal(r1.alerts[0].params.days, 10);
  const r2 = applyCheck(r1.entry, { audit: ok("A", 10) }, NOW + DAY);
  assert.deepEqual(kinds(r2), [], "same certificate, no repeat");
  const r3 = applyCheck(r2.entry, { audit: ok("A", -1) }, NOW + 2 * DAY);
  assert.deepEqual(kinds(r3), ["expired"]);
  assert.deepEqual(kinds(applyCheck(base(), { audit: ok("A", 20) }, NOW)), []);
});

test("unreachable twice in a row alerts once", () => {
  const r1 = applyCheck(base(), { audit: down }, NOW);
  assert.deepEqual(kinds(r1), []);
  assert.equal(r1.entry.grade, "A", "an unreachable result doesn't overwrite the grade");
  const r2 = applyCheck(r1.entry, { audit: down }, NOW + DAY);
  assert.deepEqual(kinds(r2), ["down"]);
  const r3 = applyCheck(r2.entry, { audit: down }, NOW + 2 * DAY);
  assert.deepEqual(kinds(r3), []);
  const back = applyCheck(r3.entry, { audit: ok() }, NOW + 3 * DAY);
  assert.equal(back.entry.fails, 0);
});

test("server errors don't count as the site being down", () => {
  const r = applyCheck({ ...base(), fails: 1 }, { error: { code: "rate_limited" } }, NOW);
  assert.deepEqual(kinds(r), []);
  assert.equal(r.entry.fails, 1);
  assert.equal(r.entry.lastError, "rate_limited");
  assert.equal(r.entry.triedAt, NOW);
  assert.equal(r.entry.checkedAt, base().checkedAt);
});

test("notable passport changes become one alert", () => {
  const changes = [{ field: "issuer", from: "A", to: "B", notable: true }, { field: "ip", notable: false }];
  const r = applyCheck(base(), { audit: ok(), changes }, NOW);
  assert.deepEqual(kinds(r), ["changed"]);
  assert.equal(r.alerts[0].params.items.length, 1);
});

test("new entries are seeded from an existing audit", () => {
  const e = newEntry("example.com", undefined, NOW, ok("B", 30));
  assert.equal(e.port, 443);
  assert.equal(e.grade, "B");
  assert.ok(e.notAfter);
  assert.equal(newEntry("example.com", 443, NOW).checkedAt, undefined);
});
