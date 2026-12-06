// Input validation: host, port policy and the browser `ip` parameter.
import { isIP, isPublicIP, isValidIP } from "./net.js";

const HOST_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/i;
const PUBLIC_DEFAULT_PORTS = [443, 8443];

export const isPublicMode = (env = {}) => !env.AUTH_TOKEN;
const allowPrivate = (env = {}) => String(env.ALLOW_PRIVATE || "") === "1";

// Allowed ports: an array, or null meaning "all except 25".
export function allowedPorts(env = {}) {
  if (env.ALLOWED_PORTS !== undefined && String(env.ALLOWED_PORTS).trim() !== "") {
    return [...new Set(String(env.ALLOWED_PORTS).split(/[\s,]+/).filter(Boolean).map(Number))]
      .filter((p) => Number.isInteger(p) && p >= 1 && p <= 65535 && p !== 25);
  }
  return isPublicMode(env) ? PUBLIC_DEFAULT_PORTS : null;
}

// Returns { host, port } or { error: { code, message } }.
export function validateTarget(rawHost, rawPort, env = {}) {
  const host = String(rawHost || "").trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  const dev = allowPrivate(env);
  if (!host) return { error: { code: "invalid_host", message: "missing host parameter" } };
  if (isIP(host)) {
    if (!dev || !isValidIP(host)) return { error: { code: "invalid_host", message: "IP addresses are not supported, use a hostname" } };
  } else if (!HOST_RE.test(host) && !(dev && host === "localhost")) {
    return { error: { code: "invalid_host", message: "invalid hostname" } };
  }
  const port = rawPort === null || rawPort === undefined || rawPort === "" ? 443 : Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { error: { code: "invalid_port", message: "port must be an integer from 1 to 65535" } };
  if (port === 25) return { error: { code: "port_not_allowed", message: "port 25 is always blocked" } };
  const allowed = allowedPorts(env);
  if (allowed && !allowed.includes(port)) {
    return { error: { code: "port_not_allowed", message: `port ${port} is not allowed on this server (allowed: ${allowed.join(", ")})` } };
  }
  return { host, port };
}

// The browser-reported server IP: accepted only when syntactically valid and public (unless ALLOW_PRIVATE=1).
export function validateBrowserIp(raw, env = {}) {
  const ip = String(raw || "").trim().replace(/^\[|\]$/g, "").toLowerCase();
  if (!ip || !isValidIP(ip)) return null;
  return isPublicIP(ip) || allowPrivate(env) ? ip : null;
}
