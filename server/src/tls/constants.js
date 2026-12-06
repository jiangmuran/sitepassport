// TLS protocol constants: versions, cipher suites, groups, alerts and the probe suite lists.
export const TLS10 = 0x0301, TLS11 = 0x0302, TLS12 = 0x0303, TLS13 = 0x0304;
const VERSION_NAMES = { 0x0300: "SSL 3.0", [TLS10]: "TLS 1.0", [TLS11]: "TLS 1.1", [TLS12]: "TLS 1.2", [TLS13]: "TLS 1.3" };
export const vname = (v) => VERSION_NAMES[v] || "0x" + v.toString(16);

export const SUITES = {
  0x1301: "TLS_AES_128_GCM_SHA256", 0x1302: "TLS_AES_256_GCM_SHA384", 0x1303: "TLS_CHACHA20_POLY1305_SHA256",
  0xc02b: "TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256", 0xc02f: "TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256",
  0xc02c: "TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384", 0xc030: "TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384",
  0xcca9: "TLS_ECDHE_ECDSA_WITH_CHACHA20_POLY1305_SHA256", 0xcca8: "TLS_ECDHE_RSA_WITH_CHACHA20_POLY1305_SHA256",
  0xc009: "TLS_ECDHE_ECDSA_WITH_AES_128_CBC_SHA", 0xc00a: "TLS_ECDHE_ECDSA_WITH_AES_256_CBC_SHA",
  0xc013: "TLS_ECDHE_RSA_WITH_AES_128_CBC_SHA", 0xc014: "TLS_ECDHE_RSA_WITH_AES_256_CBC_SHA",
  0xc023: "TLS_ECDHE_ECDSA_WITH_AES_128_CBC_SHA256", 0xc024: "TLS_ECDHE_ECDSA_WITH_AES_256_CBC_SHA384",
  0xc027: "TLS_ECDHE_RSA_WITH_AES_128_CBC_SHA256", 0xc028: "TLS_ECDHE_RSA_WITH_AES_256_CBC_SHA384",
  0x009e: "TLS_DHE_RSA_WITH_AES_128_GCM_SHA256", 0x009f: "TLS_DHE_RSA_WITH_AES_256_GCM_SHA384",
  0xccaa: "TLS_DHE_RSA_WITH_CHACHA20_POLY1305_SHA256",
  0x0033: "TLS_DHE_RSA_WITH_AES_128_CBC_SHA", 0x0039: "TLS_DHE_RSA_WITH_AES_256_CBC_SHA",
  0x009c: "TLS_RSA_WITH_AES_128_GCM_SHA256", 0x009d: "TLS_RSA_WITH_AES_256_GCM_SHA384",
  0x002f: "TLS_RSA_WITH_AES_128_CBC_SHA", 0x0035: "TLS_RSA_WITH_AES_256_CBC_SHA",
  0x003c: "TLS_RSA_WITH_AES_128_CBC_SHA256", 0x003d: "TLS_RSA_WITH_AES_256_CBC_SHA256",
  0x000a: "TLS_RSA_WITH_3DES_EDE_CBC_SHA", 0xc012: "TLS_ECDHE_RSA_WITH_3DES_EDE_CBC_SHA", 0x0016: "TLS_DHE_RSA_WITH_3DES_EDE_CBC_SHA",
  0x0005: "TLS_RSA_WITH_RC4_128_SHA", 0x0004: "TLS_RSA_WITH_RC4_128_MD5", 0xc011: "TLS_ECDHE_RSA_WITH_RC4_128_SHA", 0xc007: "TLS_ECDHE_ECDSA_WITH_RC4_128_SHA",
};
export const suiteName = (s) => SUITES[s] || "0x" + s.toString(16).padStart(4, "0");

export const GROUPS = {
  0x001d: "x25519", 0x0017: "secp256r1", 0x0018: "secp384r1", 0x0019: "secp521r1", 0x001e: "x448",
  0x11ec: "X25519MLKEM768", 0x11eb: "SecP256r1MLKEM768", 0x11ed: "SecP384r1MLKEM1024", 0x6399: "X25519Kyber768Draft00",
  0x0100: "ffdhe2048", 0x0101: "ffdhe3072",
};
export const groupName = (g) => GROUPS[g] || "0x" + g.toString(16).padStart(4, "0");
// Hybrid post-quantum (ML-KEM / Kyber) key-exchange groups.
export const PQ_GROUPS = new Set([0x11ec, 0x11eb, 0x11ed, 0x6399]);
export const isPostQuantumGroup = (g) => PQ_GROUPS.has(g);

export const ALERTS = {
  0: "close_notify", 10: "unexpected_message", 20: "bad_record_mac", 40: "handshake_failure", 42: "bad_certificate",
  47: "illegal_parameter", 50: "decode_error", 51: "decrypt_error", 70: "protocol_version", 71: "insufficient_security",
  80: "internal_error", 86: "inappropriate_fallback", 109: "missing_extension", 110: "unsupported_extension",
  112: "unrecognized_name", 120: "no_application_protocol",
};
export const HRR_RANDOM = "cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c";

// ChaCha20 is not offered for TLS 1.3: Workers WebCrypto can't decrypt it, so we could not read the certificate.
export const TLS13_SUITES = [0x1301, 0x1302];
export const MODERN12 = [0xc02b, 0xc02f, 0xc02c, 0xc030, 0xcca9, 0xcca8, 0xc009, 0xc013, 0xc00a, 0xc014, 0x009c, 0x009d, 0x002f, 0x0035];
export const PFS12 = [0xc02b, 0xc02f, 0xc02c, 0xc030, 0xcca9, 0xcca8, 0xc009, 0xc013, 0xc00a, 0xc014, 0xc023, 0xc027, 0xc024, 0xc028, 0x009e, 0x009f, 0xccaa, 0x0033, 0x0039];
export const RSA_ONLY = [0x009c, 0x009d, 0x002f, 0x0035, 0x003c, 0x003d];
export const WEAK_3DES = [0x000a, 0xc012, 0x0016];
export const WEAK_RC4 = [0x0005, 0x0004, 0xc011, 0xc007];
export const LEGACY = [0xc013, 0xc014, 0xc009, 0xc00a, 0x0033, 0x0039, 0x002f, 0x0035, 0x000a];
export const SIGALGS = [0x0403, 0x0804, 0x0401, 0x0503, 0x0805, 0x0501, 0x0806, 0x0601, 0x0807, 0x0201, 0x0203];
export const CLASSIC_GROUPS = [0x001d, 0x0017, 0x0018];
// Quick probe: also advertise X25519MLKEM768 (without a key share, like a cautious client).
// A server that prefers it answers with a HelloRetryRequest naming it, which proves TLS 1.3 + PQ support.
export const QUICK_GROUPS = [0x11ec, 0x001d, 0x0017, 0x0018];

export function kxOf(version, suite) {
  if (version === TLS13) return "(EC)DHE";
  const n = suiteName(suite);
  if (n.startsWith("TLS_ECDHE_")) return "ECDHE";
  if (n.startsWith("TLS_DHE_")) return "DHE";
  if (n.startsWith("TLS_RSA_")) return "RSA";
  return "?";
}
