// ClientHello builder.
import { concat, te, u8, u16, u24, vec8, vec16 } from "../lib/bytes.js";
import { isIP } from "../net.js";
import { TLS10, TLS12, CLASSIC_GROUPS, SIGALGS } from "./constants.js";

export function buildClientHello({ host, legacyVersion = TLS12, versions = null, suites, groups = CLASSIC_GROUPS, keyShares = [], alpn = ["h2", "http/1.1"] }) {
  const random = crypto.getRandomValues(new Uint8Array(32));
  const sessionId = crypto.getRandomValues(new Uint8Array(32));
  const exts = [];
  const ext = (type, data) => exts.push(concat(u16(type), vec16(data)));
  if (!isIP(host)) ext(0x0000, vec16(concat(u8(0), vec16(te.encode(host))))); // server_name
  ext(0x0017, new Uint8Array(0));                 // extended_master_secret
  ext(0xff01, new Uint8Array([0]));               // renegotiation_info
  ext(0x000a, vec16(concat(...groups.map(u16)))); // supported_groups
  ext(0x000b, new Uint8Array([1, 0]));            // ec_point_formats: uncompressed
  ext(0x0023, new Uint8Array(0));                 // session_ticket
  if (alpn) ext(0x0010, vec16(concat(...alpn.map((p) => vec8(te.encode(p))))));
  ext(0x0005, new Uint8Array([1, 0, 0, 0, 0]));   // status_request (OCSP)
  ext(0x000d, vec16(concat(...SIGALGS.map(u16)))); // signature_algorithms
  ext(0x0012, new Uint8Array(0));                 // signed_certificate_timestamp
  if (versions) {
    ext(0x0033, vec16(concat(...keyShares.map((k) => concat(u16(k.group), vec16(k.pub))))));
    ext(0x002d, new Uint8Array([1, 1]));          // psk_key_exchange_modes: psk_dhe_ke
    ext(0x002b, vec8(concat(...versions.map(u16)))); // supported_versions
  }
  const build = (extra) => {
    const body = concat(u16(legacyVersion), random, vec8(sessionId), vec16(concat(...suites.map(u16))),
      new Uint8Array([1, 0]), vec16(concat(...exts, ...extra)));
    return concat(u8(1), u24(body.length), body);
  };
  let hs = build([]);
  // Some old middleboxes hang on ClientHellos of 256..511 bytes; pad to 512 like browsers do.
  if (hs.length > 0xff && hs.length < 0x200) {
    const padLen = Math.max(1, 0x200 - hs.length - 4);
    hs = build([concat(u16(0x0015), vec16(new Uint8Array(padLen)))]);
  }
  return { handshake: hs, record: concat(u8(22), u16(TLS10), vec16(hs)) };
}
