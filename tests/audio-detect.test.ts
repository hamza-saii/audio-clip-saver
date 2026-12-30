import assert from "node:assert/strict";
import { test } from "node:test";
import { isAudioResponse } from "../src/background/audio-detect";

test("isAudioResponse: audio MIME type, voice clip URL or audio extension", () => {
  assert.equal(isAudioResponse("https://a.example/x", "audio/mp4"), true);
  assert.equal(
    isAudioResponse("https://cdn.fbsbx.com/v/audioclip-1.mp4", "application/octet-stream"),
    true
  );
  assert.equal(isAudioResponse("https://a.example/v/audio_clip/1", ""), true);
  assert.equal(isAudioResponse("https://a.example/v.opus?x=1", ""), true);
});

test("isAudioResponse: rejects other responses", () => {
  assert.equal(isAudioResponse("https://a.example/v.mp4", "video/mp4"), false);
  assert.equal(isAudioResponse("https://a.example/v.webm", ""), false);
  assert.equal(isAudioResponse("https://a.example/page", "text/html"), false);
});
