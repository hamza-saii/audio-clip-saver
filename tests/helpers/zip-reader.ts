// Lecteur ZIP minimal (mode STORE uniquement) pour vérifier les archives produites.

import { crc32 } from "../../src/background/zip";

export interface ReadEntry {
  name: string;
  data: Uint8Array;
}

export function readZip(zip: Uint8Array): ReadEntry[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const eocd = zip.length - 22;
  if (eocd < 0 || view.getUint32(eocd, true) !== 0x06054b50) throw new Error("EOCD absent");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const entries: ReadEntry[] = [];

  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error(`entrée centrale ${i} invalide`);
    const crc = view.getUint32(p + 16, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const localOff = view.getUint32(p + 42, true);
    const name = dec.decode(zip.subarray(p + 46, p + 46 + nameLen));

    if (view.getUint32(localOff, true) !== 0x04034b50)
      throw new Error(`en-tête local ${name} invalide`);
    const localNameLen = view.getUint16(localOff + 26, true);
    const start = localOff + 30 + localNameLen;
    const data = zip.subarray(start, start + size);
    if (crc32(data) !== crc) throw new Error(`CRC invalide pour ${name}`);

    entries.push({ name, data });
    p += 46 + nameLen;
  }
  return entries;
}

export function randomBytes(n: number, seed = 1): Uint8Array {
  const out = new Uint8Array(n);
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) >>> 0;
    out[i] = x >>> 24;
  }
  return out;
}
