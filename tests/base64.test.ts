import assert from "node:assert/strict";
import { test } from "node:test";
import { base64ToBytes, bytesToBase64, toBase64Chunks } from "../src/shared/base64";
import { randomBytes } from "./helpers/zip-reader";

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

test("aller-retour base64 sur des tailles limites", () => {
  for (const n of [0, 1, 2, 3, 4, 0x8000, 0x8001]) {
    const bytes = randomBytes(n, n + 1);
    assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes, `taille ${n}`);
  }
});

test("les morceaux se décodent indépendamment et reconstituent l'original", () => {
  const bytes = randomBytes(1_000_003);
  const chunks = toBase64Chunks(bytes, 3 * 1024);
  assert.ok(chunks.length > 1);
  assert.deepEqual(join(chunks.map(base64ToBytes)), bytes);
});

test("taille de morceau non multiple de 3 refusée", () => {
  assert.throws(() => toBase64Chunks(new Uint8Array(10), 4));
  assert.throws(() => toBase64Chunks(new Uint8Array(10), 0));
});
