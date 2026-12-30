import assert from "node:assert/strict";
import { test } from "node:test";
import {
  audioMimeFromHeader,
  indexOfBytes,
  isAudioOnlyMp4,
  sniffAudioMime,
} from "../src/shared/audio-sniff";
import { MAX_BLOB_SCAN_BYTES, MIN_AUDIO_SIZE_BYTES } from "../src/shared/constants";

const bytes = (text: string): number[] => Array.from(text, (c) => c.charCodeAt(0));

/** A blob starting with `header`, padded to `size` bytes. */
function blobOf(header: number[], size = MIN_AUDIO_SIZE_BYTES, type = ""): Blob {
  const data = new Uint8Array(size);
  data.set(header);
  return new Blob([data], { type });
}

/** An MP4 header ("ftyp" box) with the given brand. */
const mp4 = (brand: string): number[] => [0, 0, 0, 0x18, ...bytes("ftyp"), ...bytes(brand)];

test("indexOfBytes: finds a sequence, or -1", () => {
  const hay = new Uint8Array([1, 2, 3, 4, 3, 4]);
  assert.equal(indexOfBytes(hay, [3, 4]), 2);
  assert.equal(indexOfBytes(hay, [4, 5]), -1);
  assert.equal(indexOfBytes(new Uint8Array([1]), [1, 2]), -1);
});

test("audioMimeFromHeader: recognizes Ogg, MP3, WAV and M4A headers", () => {
  const head = (h: number[]): Uint8Array => {
    const out = new Uint8Array(16);
    out.set(h);
    return out;
  };
  assert.equal(audioMimeFromHeader(head(bytes("OggS"))), "audio/ogg");
  assert.equal(audioMimeFromHeader(head(bytes("ID3"))), "audio/mpeg");
  assert.equal(audioMimeFromHeader(head([0xff, 0xfb])), "audio/mpeg");
  assert.equal(
    audioMimeFromHeader(head([...bytes("RIFF"), 0, 0, 0, 0, ...bytes("WAVE")])),
    "audio/wav"
  );
  assert.equal(audioMimeFromHeader(head(mp4("M4A "))), "audio/mp4");
  assert.equal(audioMimeFromHeader(head(mp4("isom"))), null);
  assert.equal(audioMimeFromHeader(head(bytes("%PDF"))), null);
});

test("isAudioOnlyMp4: a sound track and no video track", () => {
  assert.equal(isAudioOnlyMp4(new Uint8Array(bytes("....soun...."))), true);
  assert.equal(isAudioOnlyMp4(new Uint8Array(bytes("..soun..vide.."))), false);
  assert.equal(isAudioOnlyMp4(new Uint8Array(bytes("....vide...."))), false);
});

test("sniffAudioMime: an audio type is trusted, without its parameters", async () => {
  assert.equal(
    await sniffAudioMime(new Blob(["x"], { type: "Audio/WebM;codecs=opus" })),
    "audio/webm"
  );
});

test("sniffAudioMime: images, text and JSON are never sniffed", async () => {
  for (const type of ["image/png", "text/plain", "application/json"]) {
    assert.equal(
      await sniffAudioMime(blobOf(bytes("OggS"), MIN_AUDIO_SIZE_BYTES, type)),
      null,
      type
    );
  }
});

test("sniffAudioMime: blobs outside the size limits are not sniffed", async () => {
  assert.equal(await sniffAudioMime(blobOf(bytes("OggS"), MIN_AUDIO_SIZE_BYTES - 1)), null);
  assert.equal(await sniffAudioMime(blobOf(bytes("OggS"), MAX_BLOB_SCAN_BYTES + 1)), null);
});

test("sniffAudioMime: untyped blobs are recognized by their bytes", async () => {
  assert.equal(await sniffAudioMime(blobOf(bytes("OggS"))), "audio/ogg");
  assert.equal(await sniffAudioMime(blobOf(mp4("M4A "))), "audio/mp4");
  const generic = [...mp4("isom"), ...bytes("....soun")];
  assert.equal(await sniffAudioMime(blobOf(generic)), "audio/mp4");
  assert.equal(await sniffAudioMime(blobOf([...generic, ...bytes("vide")])), null);
  assert.equal(await sniffAudioMime(blobOf(bytes("%PDF"))), null);
});
