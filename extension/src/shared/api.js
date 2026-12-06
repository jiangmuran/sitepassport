// Thin client for the SitePassport server (see docs/API.md).
import { VERSION } from "./config.js";

export class ApiError extends Error {
  constructor(code, message, status) { super(message || code); this.code = code; this.status = status; }
}

export async function call(s, path, params = {}, timeoutMs = 60000) {
  if (!s.endpoint) throw new ApiError("not_configured");
  const u = new URL(s.endpoint + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
  const headers = { "x-sitepassport-client": "ext/" + VERSION };
  if (s.server === "custom" && s.token) headers.authorization = "Bearer " + s.token;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  let r;
  try {
    r = await fetch(u, { headers, signal: ac.signal, cache: "no-store", credentials: "omit" });
  } catch (e) {
    throw new ApiError(e.name === "AbortError" ? "timeout" : "network", e.message);
  } finally {
    clearTimeout(timer);
  }
  let j = null;
  try { j = await r.json(); } catch { /* handled below */ }
  if (!r.ok) {
    const code = (j && j.error && j.error.code) || (r.status === 401 ? "unauthorized" : r.status === 429 ? "rate_limited" : "http");
    throw new ApiError(code, (j && j.error && j.error.message) || "HTTP " + r.status, r.status);
  }
  if (!j) throw new ApiError("bad_response", "HTTP " + r.status);
  return j;
}

export const errorInfo = (e) => ({ code: (e && e.code) || "network", message: (e && e.message) || String(e) });
