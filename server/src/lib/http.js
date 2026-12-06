// JSON / error response helpers and CORS.
import { te } from "./bytes.js";

export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-sitepassport-client",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-max-age": "86400",
};

export const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS, ...extra },
  });

const STATUS = {
  unauthorized: 401, rate_limited: 429, invalid_host: 400, invalid_port: 400,
  port_not_allowed: 400, not_found: 404, internal: 500,
};

export const error = (code, message, extra = {}) => json({ error: { code, message } }, STATUS[code] || 500, extra);

export function timingSafeEqual(a, b) {
  const x = te.encode(a), y = te.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}
