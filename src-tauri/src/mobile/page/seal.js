// Lens Mobile: ChaCha20-Poly1305 (RFC 8439) in plain JavaScript.
//
// The phone talks to Lens over plain HTTP on the home network (there is no certificate Lens could
// use), so the browser's WebCrypto is not available (it needs a secure context). Every message is
// sealed with this AEAD instead, under the key from the QR code, which never crosses the network
// (it rides in the URL fragment). Checked against RFC 8439's test vectors in
// src/__tests__/mobileSeal.test.ts and against Rust's `ring` in src-tauri/src/mobile/seal.rs.
// ASCII only: the page is served as-is.
(function (root) {
  "use strict";

  function rotl(v, c) {
    return ((v << c) | (v >>> (32 - c))) >>> 0;
  }

  function quarter(s, a, b, c, d) {
    s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl(s[d] ^ s[a], 16);
    s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl(s[b] ^ s[c], 12);
    s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl(s[d] ^ s[a], 8);
    s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl(s[b] ^ s[c], 7);
  }

  function u32le(b, i) {
    return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
  }

  // One 64-byte ChaCha20 block.
  function block(key, counter, nonce) {
    var st = new Uint32Array(16);
    st[0] = 0x61707865; st[1] = 0x3320646e; st[2] = 0x79622d32; st[3] = 0x6b206574;
    for (var i = 0; i < 8; i++) st[4 + i] = u32le(key, i * 4);
    st[12] = counter >>> 0;
    st[13] = u32le(nonce, 0); st[14] = u32le(nonce, 4); st[15] = u32le(nonce, 8);
    var w = new Uint32Array(st);
    for (var r = 0; r < 10; r++) {
      quarter(w, 0, 4, 8, 12); quarter(w, 1, 5, 9, 13); quarter(w, 2, 6, 10, 14); quarter(w, 3, 7, 11, 15);
      quarter(w, 0, 5, 10, 15); quarter(w, 1, 6, 11, 12); quarter(w, 2, 7, 8, 13); quarter(w, 3, 4, 9, 14);
    }
    var out = new Uint8Array(64);
    for (var j = 0; j < 16; j++) {
      var v = (w[j] + st[j]) >>> 0;
      out[j * 4] = v & 255; out[j * 4 + 1] = (v >>> 8) & 255; out[j * 4 + 2] = (v >>> 16) & 255; out[j * 4 + 3] = v >>> 24;
    }
    return out;
  }

  function chacha20(key, counter, nonce, data) {
    var out = new Uint8Array(data.length);
    for (var off = 0; off < data.length; off += 64) {
      var ks = block(key, counter + off / 64, nonce);
      for (var i = 0; i < 64 && off + i < data.length; i++) out[off + i] = data[off + i] ^ ks[i];
    }
    return out;
  }

  // Poly1305 with BigInt: messages here are small (a few hundred bytes), so clarity wins.
  var P = (BigInt(1) << BigInt(130)) - BigInt(5);
  function leNum(b, from, to) {
    var n = BigInt(0);
    for (var i = to - 1; i >= from; i--) n = (n << BigInt(8)) | BigInt(b[i]);
    return n;
  }

  function poly1305(key32, msg) {
    var r = leNum(key32, 0, 16) & BigInt("0x0ffffffc0ffffffc0ffffffc0fffffff");
    var s = leNum(key32, 16, 32);
    var acc = BigInt(0);
    for (var off = 0; off < msg.length; off += 16) {
      var end = Math.min(off + 16, msg.length);
      var n = leNum(msg, off, end) | (BigInt(1) << BigInt(8 * (end - off)));
      acc = ((acc + n) * r) % P;
    }
    acc = (acc + s) & ((BigInt(1) << BigInt(128)) - BigInt(1));
    var tag = new Uint8Array(16);
    for (var i = 0; i < 16; i++) { tag[i] = Number(acc & BigInt(255)); acc >>= BigInt(8); }
    return tag;
  }

  function pad16(n) {
    return (16 - (n % 16)) % 16;
  }

  function macData(aad, ct) {
    var len = aad.length + pad16(aad.length) + ct.length + pad16(ct.length) + 16;
    var m = new Uint8Array(len);
    m.set(aad, 0);
    var o = aad.length + pad16(aad.length);
    m.set(ct, o);
    o += ct.length + pad16(ct.length);
    var lens = [aad.length, ct.length];
    for (var k = 0; k < 2; k++) {
      var v = lens[k];
      for (var i = 0; i < 8; i++) { m[o + k * 8 + i] = v & 255; v = Math.floor(v / 256); }
    }
    return m;
  }

  function seal(key, nonce, plain, aad) {
    var otk = block(key, 0, nonce).subarray(0, 32);
    var ct = chacha20(key, 1, nonce, plain);
    var tag = poly1305(otk, macData(aad, ct));
    var out = new Uint8Array(ct.length + 16);
    out.set(ct, 0);
    out.set(tag, ct.length);
    return out;
  }

  // Returns the plaintext, or null when the tag doesn't match.
  function open(key, nonce, sealed, aad) {
    if (sealed.length < 16) return null;
    var ct = sealed.subarray(0, sealed.length - 16);
    var tag = sealed.subarray(sealed.length - 16);
    var otk = block(key, 0, nonce).subarray(0, 32);
    var want = poly1305(otk, macData(aad, ct));
    var diff = 0;
    for (var i = 0; i < 16; i++) diff |= want[i] ^ tag[i];
    if (diff !== 0) return null;
    return chacha20(key, 1, nonce, ct);
  }

  // Lens Mobile frames: [version 1][counter: 8 bytes big-endian][ciphertext + tag].
  // Nonce: [direction byte][0 0 0][counter: 8 bytes big-endian]. 0 = phone to PC, 1 = PC to phone.
  // The session's challenge (from the PC, fresh for each connection) is the associated data, so a
  // frame recorded from one connection is refused on another.
  function nonceFor(dir, counter) {
    var n = new Uint8Array(12);
    n[0] = dir;
    var c = counter;
    for (var i = 11; i >= 4; i--) { n[i] = c % 256; c = Math.floor(c / 256); }
    return n;
  }

  function frame(key, dir, counter, plain, aad) {
    var n = nonceFor(dir, counter);
    var body = seal(key, n, plain, aad);
    var out = new Uint8Array(9 + body.length);
    out[0] = 1;
    out.set(n.subarray(4), 1);
    out.set(body, 9);
    return out;
  }

  // { counter, plain } or null.
  function unframe(key, dir, bytes, aad) {
    if (bytes.length < 9 + 16 || bytes[0] !== 1) return null;
    var counter = 0;
    for (var i = 1; i < 9; i++) counter = counter * 256 + bytes[i];
    var plain = open(key, nonceFor(dir, counter), bytes.subarray(9), aad);
    return plain ? { counter: counter, plain: plain } : null;
  }

  function fromB64url(s) {
    s = String(s).replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function fromHex(h) {
    var out = new Uint8Array(h.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
    return out;
  }

  var api = { seal: seal, open: open, chacha20: chacha20, poly1305: poly1305, block: block, frame: frame, unframe: unframe, nonceFor: nonceFor, fromB64url: fromB64url, fromHex: fromHex };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.LensSeal = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
