import assert from "node:assert/strict";
import { test } from "node:test";
import {
  audioUrlExtension,
  guessExtension,
  isAudioMime,
  mimeEssence,
} from "../src/shared/audio-format";

test("guessExtension: a WebM/Opus recording is saved as .webm, not .ogg", () => {
  // Regression: the page hook matched "opus" in the codecs parameter before "webm"
  assert.equal(guessExtension("audio/webm;codecs=opus"), "webm");
  assert.equal(guessExtension('audio/webm; codecs="opus"'), "webm");
});

test("guessExtension: maps MIME types to extensions", () => {
  assert.equal(guessExtension("audio/mpeg"), "mp3");
  assert.equal(guessExtension("audio/ogg"), "ogg");
  assert.equal(guessExtension("audio/ogg; codecs=opus"), "ogg");
  assert.equal(guessExtension("audio/opus"), "ogg");
  assert.equal(guessExtension("audio/wav"), "wav");
  assert.equal(guessExtension("audio/x-wav"), "wav");
  assert.equal(guessExtension("audio/aac"), "aac");
  assert.equal(guessExtension("AUDIO/MPEG"), "mp3");
});

test("guessExtension: voice messages and unknown types fall back to .m4a", () => {
  assert.equal(guessExtension("audio/mp4"), "m4a");
  assert.equal(guessExtension("application/octet-stream"), "m4a");
  assert.equal(guessExtension(""), "m4a");
});

test("guessExtension: uses the URL extension when the MIME type says nothing", () => {
  assert.equal(guessExtension("application/octet-stream", "https://a.example/v.mp3?x=1"), "mp3");
  assert.equal(guessExtension("", "https://a.example/v.OGG"), "ogg");
  assert.equal(guessExtension("", "https://a.example/v.opus"), "ogg");
  assert.equal(guessExtension("", "https://a.example/v.wav"), "wav");
  assert.equal(guessExtension("", "https://a.example/v.aac"), "aac");
  assert.equal(guessExtension("", "https://a.example/v.m4a"), "m4a");
});

test("audioUrlExtension: only an audio extension right before the query or the end", () => {
  assert.equal(audioUrlExtension("https://a.example/v.mp3"), "mp3");
  assert.equal(audioUrlExtension("https://a.example/v.mp3?x=1"), "mp3");
  assert.equal(audioUrlExtension("https://a.example/v.mp3/next"), "");
  assert.equal(audioUrlExtension("https://a.example/v.webm"), "");
  assert.equal(audioUrlExtension("https://a.example/page.html"), "");
});

test("isAudioMime and mimeEssence: ignore parameters and case", () => {
  assert.equal(mimeEssence(" Audio/WebM ; codecs=opus"), "audio/webm");
  assert.equal(isAudioMime("audio/mp4"), true);
  assert.equal(isAudioMime("Audio/MPEG; x=1"), true);
  assert.equal(isAudioMime("video/mp4"), false);
  assert.equal(isAudioMime(""), false);
});
