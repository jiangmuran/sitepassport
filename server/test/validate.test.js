import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedPorts, validateBrowserIp, validateTarget } from "../src/validate.js";

const PUB = {};
const PRIV = { AUTH_TOKEN: "t" };

test("allowed ports per mode", () => {
  assert.deepEqual(allowedPorts(PUB), [443, 8443]);
  assert.equal(allowedPorts(PRIV), null);
  assert.deepEqual(allowedPorts({ ALLOWED_PORTS: "443, 1010,25" }), [443, 1010]);
  assert.deepEqual(allowedPorts({ AUTH_TOKEN: "t", ALLOWED_PORTS: "443" }), [443]);
});

test("ports in public mode", () => {
  assert.deepEqual(validateTarget("example.com", null, PUB), { host: "example.com", port: 443 });
  assert.equal(validateTarget("example.com", "8443", PUB).port, 8443);
  assert.equal(validateTarget("example.com", "1010", PUB).error.code, "port_not_allowed");
  assert.equal(validateTarget("example.com", "25", PUB).error.code, "port_not_allowed");
  assert.equal(validateTarget("example.com", "0", PUB).error.code, "invalid_port");
  assert.equal(validateTarget("example.com", "70000", PUB).error.code, "invalid_port");
  assert.equal(validateTarget("example.com", "abc", PUB).error.code, "invalid_port");
});

test("ports in private mode and with ALLOWED_PORTS", () => {
  assert.equal(validateTarget("example.com", "1010", PRIV).port, 1010);
  assert.equal(validateTarget("example.com", "25", PRIV).error.code, "port_not_allowed");
  assert.equal(validateTarget("example.com", "1010", { ALLOWED_PORTS: "443,1010" }).port, 1010);
  assert.equal(validateTarget("example.com", "8443", { ALLOWED_PORTS: "443,1010" }).error.code, "port_not_allowed");
  assert.equal(validateTarget("example.com", "25", { ALLOWED_PORTS: "25" }).error.code, "port_not_allowed");
});

test("hosts", () => {
  assert.equal(validateTarget(" Example.COM. ", null, PUB).host, "example.com");
  assert.equal(validateTarget("xn--fiqs8s.cn", null, PUB).host, "xn--fiqs8s.cn");
  for (const bad of ["", null, "localhost", "foo", "-a.com", "a..com", "a.com/x", "a com.com", "a.123", "1.2.3.4", "::1", "[2001:db8::1]"]) {
    assert.equal(validateTarget(bad, null, PUB).error.code, "invalid_host", String(bad));
  }
  assert.equal(validateTarget("1.2.3.4", null, { ALLOW_PRIVATE: "1" }).host, "1.2.3.4");
  assert.equal(validateTarget("localhost", null, { ALLOW_PRIVATE: "1" }).host, "localhost");
  assert.equal(validateTarget("999.1.1.1", null, { ALLOW_PRIVATE: "1" }).error.code, "invalid_host");
});

test("browser ip parameter", () => {
  assert.equal(validateBrowserIp("140.82.112.3", PUB), "140.82.112.3");
  assert.equal(validateBrowserIp("[2606:4700::1]", PUB), "2606:4700::1");
  assert.equal(validateBrowserIp("10.0.0.1", PUB), null);
  assert.equal(validateBrowserIp("10.0.0.1", { ALLOW_PRIVATE: "1" }), "10.0.0.1");
  assert.equal(validateBrowserIp("256.1.1.1", PUB), null);
  assert.equal(validateBrowserIp("abc", PUB), null);
  assert.equal(validateBrowserIp("1::2::3", PUB), null);
  assert.equal(validateBrowserIp("", PUB), null);
});
