// Probe orchestration: quickTLS (one handshake) and fullTLS (versions, weak suites, PQ, certificate).
import { pool } from "../lib/bytes.js";
import {
  CLASSIC_GROUPS, LEGACY, MODERN12, QUICK_GROUPS, RSA_ONLY, TLS10, TLS11, TLS12, TLS13, TLS13_SUITES,
  WEAK_3DES, WEAK_RC4, isPostQuantumGroup,
} from "./constants.js";
import { makeKeyShares } from "./keys.js";
import { probe } from "./probe.js";

// Returns { ok, blocked, error, alert } or { ok, version, cipher, keyExchange, group, postQuantum, hrr }.
export async function quickTLS(host, port) {
  const keyShares = await makeKeyShares();
  const r = await probe(host, port, { versions: [TLS13, TLS12], suites: [...TLS13_SUITES, ...MODERN12], groups: QUICK_GROUPS, keyShares });
  if (!r.ok) return { ok: false, blocked: !!r.blocked, error: r.error || null, alert: r.alert || null };
  const group = r.hrr ? r.selectedGroup : r.group;
  return {
    ok: true, version: r.versionName, cipher: r.suiteName, keyExchange: r.kx, group: r.groupName || null,
    postQuantum: group !== undefined && isPostQuantumGroup(group), hrr: r.hrr || false,
  };
}

// Returns { tls, certs }. tls.reachable is false when the TCP connection could not be opened.
export async function fullTLS(host, port) {
  const keyShares = await makeKeyShares();
  const main = await probe(host, port, { versions: [TLS13, TLS12], suites: [...TLS13_SUITES, ...MODERN12], groups: CLASSIC_GROUPS, keyShares, wantCert: true }, 8000);
  if (!main.ok && main.connectFailed) return { tls: { reachable: false, blocked: !!main.blocked, error: main.error }, certs: [] };
  const specs = {
    tls12: { legacyVersion: TLS12, suites: [...MODERN12, 0x009e, 0x009f, 0x0033, 0x0039], wantCert: true },
    rsaKx: { legacyVersion: TLS12, suites: RSA_ONLY },
    des3: { legacyVersion: TLS12, suites: WEAK_3DES },
    rc4: { legacyVersion: TLS12, suites: WEAK_RC4 },
    tls11: { legacyVersion: TLS11, suites: LEGACY },
    tls10: { legacyVersion: TLS10, suites: LEGACY },
    pq: { versions: [TLS13], suites: TLS13_SUITES, groups: [0x11ec], keyShares: [] },
  };
  const names = Object.keys(specs);
  const res = await pool(names.map((k) => () => probe(host, port, specs[k])), 4);
  const p = Object.fromEntries(names.map((k, i) => [k, res[i]]));

  const accepted = (r, v) => r.ok && !r.hrr && (v ? r.version === v : true);
  const versions = {
    "TLS 1.3": main.ok && main.version === TLS13,
    "TLS 1.2": accepted(p.tls12, TLS12),
    "TLS 1.1": accepted(p.tls11, TLS11),
    "TLS 1.0": accepted(p.tls10, TLS10),
  };
  // Some servers are TLS 1.3 only: the main probe gets 1.3 and the 1.2 probe fails.
  const certSource = main.certs ? main : (p.tls12.certs ? p.tls12 : null);
  const anyHandshake = main.ok || Object.values(p).some((r) => r.ok);
  const tls = {
    reachable: true,
    handshake: anyHandshake,
    negotiated: main.ok ? { version: main.versionName, cipher: main.suiteName, keyExchange: main.kx, group: main.groupName || null, alpn: main.alpn || null, hrr: main.hrr || false } : null,
    negotiatedError: main.ok ? null : (main.alert || main.error || null),
    versions,
    tls12: p.tls12.ok ? { cipher: p.tls12.suiteName, keyExchange: p.tls12.kx, group: p.tls12.groupName || null, dhBits: p.tls12.dhBits || null, secureRenegotiation: p.tls12.secureRenegotiation, extendedMasterSecret: p.tls12.extendedMasterSecret } : null,
    acceptsRsaKeyExchange: accepted(p.rsaKx) ? p.rsaKx.suiteName : false,
    accepts3DES: accepted(p.des3) ? p.des3.suiteName : false,
    acceptsRC4: accepted(p.rc4) ? p.rc4.suiteName : false,
    postQuantum: p.pq.ok && p.pq.hrr && p.pq.selectedGroup === 0x11ec ? "X25519MLKEM768" : (main.group === 0x11ec ? "X25519MLKEM768" : false),
    ocspStapled: !!(certSource && certSource.ocspStapled) || !!p.tls12.ocspStapled,
    sctViaTls: (certSource && certSource.sctViaTls) || 0,
  };
  return { tls, certs: certSource ? certSource.certs : [] };
}
