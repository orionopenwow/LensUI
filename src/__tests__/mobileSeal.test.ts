// Lens Mobile's in-page AEAD (src-tauri/src/mobile/page/seal.js) against RFC 8439's vectors.
import { describe, expect, test } from "bun:test";
// @ts-expect-error plain JS served to the phone, no types
import seal from "../../src-tauri/src/mobile/page/seal.js";

const hex = (h: string) => Uint8Array.from(h.replace(/[^0-9a-f]/gi, "").match(/../g)!.map((b) => parseInt(b, 16)));
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

describe("Lens Mobile seal", () => {
  test("RFC 8439 2.5.2 Poly1305", () => {
    const key = hex("85:d6:be:78:57:55:6d:33:7f:44:52:fe:42:d5:06:a8:01:03:80:8a:fb:0d:b2:fd:4a:bf:f6:af:41:49:f5:1b");
    const msg = new TextEncoder().encode("Cryptographic Forum Research Group");
    expect(toHex(seal.poly1305(key, msg))).toBe("a8061dc1305136c6c22b8baf0c0127a9");
  });

  test("RFC 8439 2.8.2 AEAD seal and open", () => {
    const key = hex("808182838485868788898a8b8c8d8e8f909192939495969798999a9b9c9d9e9f");
    const nonce = hex("070000004041424344454647");
    const aad = hex("50515253c0c1c2c3c4c5c6c7");
    const plain = new TextEncoder().encode(
      "Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it.",
    );
    const out = seal.seal(key, nonce, plain, aad);
    const h = toHex(out);
    expect(h.startsWith("d31a8d34648e60db7b86afbc53ef7ec2")).toBe(true);
    expect(h.endsWith("61161ae10b594f09e26a7e902ecbd0600691")).toBe(true);
    expect(new TextDecoder().decode(seal.open(key, nonce, out, aad))).toBe(new TextDecoder().decode(plain));
    out[3] ^= 1;
    expect(seal.open(key, nonce, out, aad)).toBeNull();
  });

  test("frames carry the counter and are bound to the session challenge", () => {
    const key = new Uint8Array(32).fill(7);
    const aad = new Uint8Array(16).fill(1);
    const f = seal.frame(key, 0, 300, new TextEncoder().encode('{"t":"ping"}'), aad);
    expect(f[0]).toBe(1);
    const back = seal.unframe(key, 0, f, aad);
    expect(back.counter).toBe(300);
    expect(new TextDecoder().decode(back.plain)).toBe('{"t":"ping"}');
    // Another connection (another challenge) or the other direction: refused.
    expect(seal.unframe(key, 0, f, new Uint8Array(16).fill(2))).toBeNull();
    expect(seal.unframe(key, 1, f, aad)).toBeNull();
  });
});

test("the same bytes as Rust's ring (src-tauri/src/mobile/seal.rs JS_PING_FRAME)", () => {
  const f = seal.frame(new Uint8Array(32).fill(7), 0, 300, new TextEncoder().encode('{"t":"ping"}'), new Uint8Array(16).fill(1));
  expect(toHex(f)).toBe("01000000000000012c5550893bfb0b98db4831ba8764dfa177b324863cd9d82acf06d1ccf6");
});
