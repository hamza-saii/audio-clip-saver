// Chunked base64 encoding/decoding.
// Used to transfer large binary payloads between the service worker and the
// offscreen document over chrome.runtime.sendMessage (which only transports JSON).

/**
 * Splits `bytes` into independently decodable base64 chunks.
 * `chunkBytes` must be a positive multiple of 3 (otherwise "=" padding would
 * appear in the middle of the reassembled stream).
 */
export function toBase64Chunks(bytes: Uint8Array, chunkBytes: number): string[] {
  if (chunkBytes <= 0 || chunkBytes % 3 !== 0) {
    throw new Error(`chunkBytes must be a positive multiple of 3 (received ${chunkBytes})`);
  }
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkBytes) {
    chunks.push(bytesToBase64(bytes.subarray(i, i + chunkBytes)));
  }
  return chunks;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const step = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}
