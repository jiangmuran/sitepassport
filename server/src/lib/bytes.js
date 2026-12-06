// Byte helpers shared by the TLS, X.509 and DNS code.
export const te = new TextEncoder();
export const td = new TextDecoder();

export function concat(...parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
export const u8 = (n) => new Uint8Array([n & 255]);
export const u16 = (n) => new Uint8Array([(n >> 8) & 255, n & 255]);
export const u24 = (n) => new Uint8Array([(n >> 16) & 255, (n >> 8) & 255, n & 255]);
export const vec8 = (b) => concat(u8(b.length), b);
export const vec16 = (b) => concat(u16(b.length), b);
export const vec24 = (b) => concat(u24(b.length), b);
export const rd16 = (b, o) => (b[o] << 8) | b[o + 1];
export const rd24 = (b, o) => (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];
export const hex = (b, sep = "") => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(sep);

export function b64(b) {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
export const sha = async (alg, data) => new Uint8Array(await crypto.subtle.digest(alg, data));

// Bounds-checked sequential reader over a byte array.
export class Reader {
  constructor(b, o = 0, end = b.length) { this.b = b; this.o = o; this.end = end; }
  left() { return this.end - this.o; }
  need(n) { if (this.o + n > this.end) throw new Error("truncated message"); }
  u8() { this.need(1); return this.b[this.o++]; }
  u16() { this.need(2); const v = rd16(this.b, this.o); this.o += 2; return v; }
  u24() { this.need(3); const v = rd24(this.b, this.o); this.o += 3; return v; }
  bytes(n) { this.need(n); const v = this.b.subarray(this.o, this.o + n); this.o += n; return v; }
  v8() { return this.bytes(this.u8()); }
  v16() { return this.bytes(this.u16()); }
  v24() { return this.bytes(this.u24()); }
}

// Run async task factories with at most `limit` in flight.
export async function pool(tasks, limit) {
  const results = new Array(tasks.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (next < tasks.length) { const i = next++; results[i] = await tasks[i](); }
  }));
  return results;
}

export const errMsg = (e) => String((e && e.message) || e);
