import { test } from "node:test";
import assert from "node:assert/strict";
import { inCloudflare, isPublicIP, isValidIP, reverseName, expandIPv6 } from "../src/net.js";

test("inCloudflare", () => {
  assert.ok(inCloudflare("104.16.123.96"));
  assert.ok(inCloudflare("172.67.1.1"));
  assert.ok(inCloudflare("162.159.0.1"));
  assert.ok(inCloudflare("2606:4700::6810:7b60"));
  assert.ok(!inCloudflare("140.82.112.3"));
  assert.ok(!inCloudflare("8.8.8.8"));
  assert.ok(!inCloudflare("2001:4860::8888"));
});

test("isPublicIP", () => {
  for (const ip of ["10.1.2.3", "127.0.0.1", "0.0.0.0", "169.254.1.1", "172.16.0.1", "172.31.255.255", "192.168.1.1", "100.64.0.1", "224.0.0.1", "::1", "::", "fd00::1", "fe80::1"]) assert.ok(!isPublicIP(ip), ip);
  for (const ip of ["8.8.8.8", "172.32.0.1", "140.82.112.3", "2001:4860::8888"]) assert.ok(isPublicIP(ip), ip);
});

test("isValidIP", () => {
  for (const ip of ["1.2.3.4", "255.255.255.255", "::1", "2001:db8::1", "1:2:3:4:5:6:7:8", "::ffff:1.2.3.4"]) assert.ok(isValidIP(ip), ip);
  for (const ip of ["1.2.3", "256.0.0.1", "01.2.3.4", "1:2:3", "1::2::3", "12345::1", "g::1", ""]) assert.ok(!isValidIP(ip), ip);
});

test("reverseName", () => {
  assert.equal(reverseName("1.2.3.4"), "4.3.2.1");
  assert.equal(expandIPv6("2001:db8::1"), "20010db8000000000000000000000001");
  assert.equal(reverseName("2001:db8::1"), "1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2");
});
