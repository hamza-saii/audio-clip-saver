// Recognizes audio in a Blob whose MIME type is missing or generic, from its first
// bytes ("magic numbers"). Used by the page hook on decrypted voice messages.
// No DOM or chrome.* beyond Blob: unit-tested in Node.

import { AUDIO_MIME, isAudioMime, mimeEssence } from "./audio-format";
import { MAX_BLOB_SCAN_BYTES, MIN_AUDIO_SIZE_BYTES } from "./constants";

const HEADER_BYTES = 16;
const MP4_SOUND_TRACK = [0x73, 0x6f, 0x75, 0x6e] as const; // "soun" handler
const MP4_VIDEO_TRACK = [0x76, 0x69, 0x64, 0x65] as const; // "vide" handler

/** Index of the first occurrence of `needle` in `hay`, or -1. */
export function indexOfBytes(hay: Uint8Array, needle: readonly number[]): number {
  outer: for (let i = 0; i <= hay.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (hay[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...bytes.subarray(start, end));
}

/** MIME type of a known audio header (Ogg, MP3, WAV, M4A), or null. Generic MP4 is not decided here. */
export function audioMimeFromHeader(head: Uint8Array): string | null {
  if (ascii(head, 0, 4) === "OggS") return AUDIO_MIME.OGG;
  // ID3 tag, or an MPEG audio frame sync (11 set bits)
  if (ascii(head, 0, 3) === "ID3" || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) {
    return AUDIO_MIME.MPEG;
  }
  if (ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 12) === "WAVE") return AUDIO_MIME.WAV;
  if (isMp4(head)) {
    const brand = ascii(head, 8, 12);
    if (brand.startsWith("M4A") || brand.startsWith("M4B")) return AUDIO_MIME.MP4;
  }
  return null;
}

function isMp4(head: Uint8Array): boolean {
  return ascii(head, 4, 8) === "ftyp";
}

/** An MP4 file is audio when it has a sound track and no video track. */
export function isAudioOnlyMp4(bytes: Uint8Array): boolean {
  return indexOfBytes(bytes, MP4_SOUND_TRACK) !== -1 && indexOfBytes(bytes, MP4_VIDEO_TRACK) === -1;
}

/** Audio MIME type of the blob (its own type, or sniffed from its bytes), or null if not audio. */
export async function sniffAudioMime(blob: Blob): Promise<string | null> {
  const type = mimeEssence(blob.type);
  if (isAudioMime(type)) return type;
  if (type.startsWith("image/") || type.startsWith("text/") || type.includes("json")) return null;
  if (blob.size < MIN_AUDIO_SIZE_BYTES || blob.size > MAX_BLOB_SCAN_BYTES) return null;

  const head = new Uint8Array(await blob.slice(0, HEADER_BYTES).arrayBuffer());
  const known = audioMimeFromHeader(head);
  if (known) return known;
  if (isMp4(head) && isAudioOnlyMp4(new Uint8Array(await blob.arrayBuffer()))) {
    return AUDIO_MIME.MP4;
  }
  return null;
}
