// TLS 1.3 key schedule, only as far as decrypting the server's Certificate message.
import { concat, sha, te, u8, u16, vec8 } from "../lib/bytes.js";

async function hmac(hash, key, data) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}
export async function expandLabel(hash, secret, label, context, length) {
  const info = concat(u16(length), vec8(te.encode("tls13 " + label)), vec8(context));
  let out = new Uint8Array(0), t = new Uint8Array(0);
  for (let i = 1; out.length < length; i++) { t = await hmac(hash, secret, concat(t, info, u8(i))); out = concat(out, t); }
  return out.slice(0, length);
}
export async function handshakeKeys(suite, shared, transcript) {
  const hash = suite === 0x1302 ? "SHA-384" : "SHA-256";
  const hl = hash === "SHA-384" ? 48 : 32;
  const zeros = new Uint8Array(hl);
  const early = await hmac(hash, zeros, zeros);
  const derived = await expandLabel(hash, early, "derived", await sha(hash, new Uint8Array(0)), hl);
  const hsSecret = await hmac(hash, derived, shared);
  const sTraffic = await expandLabel(hash, hsSecret, "s hs traffic", await sha(hash, transcript), hl);
  const keyLen = suite === 0x1302 ? 32 : 16;
  const key = await crypto.subtle.importKey("raw", await expandLabel(hash, sTraffic, "key", new Uint8Array(0), keyLen), "AES-GCM", false, ["decrypt"]);
  const iv = await expandLabel(hash, sTraffic, "iv", new Uint8Array(0), 12);
  return { key, iv, seq: 0 };
}
export async function decryptRecord(keys, rec) {
  const nonce = keys.iv.slice();
  let s = keys.seq++;
  for (let i = 11; i >= 4 && s > 0; i--) { nonce[i] ^= s & 255; s = Math.floor(s / 256); }
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce, additionalData: rec.header, tagLength: 128 }, keys.key, rec.body));
  let end = pt.length - 1;
  while (end >= 0 && pt[end] === 0) end--;
  return { type: pt[end], data: pt.subarray(0, end) };
}

export async function makeKeyShares() {
  const shares = [];
  try {
    const kp = await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"]);
    shares.push({ group: 0x001d, priv: kp.privateKey, pub: new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)) });
  } catch { /* runtime lacks X25519: offer P-256 only */ }
  const p = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  shares.push({ group: 0x0017, priv: p.privateKey, pub: new Uint8Array(await crypto.subtle.exportKey("raw", p.publicKey)) });
  return shares;
}
export async function sharedSecret(share, serverPub) {
  if (share.group === 0x001d) {
    const pub = await crypto.subtle.importKey("raw", serverPub, { name: "X25519" }, false, []);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: "X25519", public: pub }, share.priv, 256));
  }
  const pub = await crypto.subtle.importKey("raw", serverPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, share.priv, 256));
}
