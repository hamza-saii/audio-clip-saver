import assert from "node:assert/strict";
import { test } from "node:test";
import { isAudioResponse } from "../src/background/audio-detect";
import {
  DEFAULT_CONFIG,
  isExcludedUrl,
  matchesAllowedHosts,
  matchesHostPattern,
  sanitizeConfig,
  sanitizeFilenamePrefix,
} from "../src/shared/config";

test("sanitizeConfig returns defaults for missing or invalid input", () => {
  assert.deepEqual(sanitizeConfig(null), DEFAULT_CONFIG);
  assert.deepEqual(sanitizeConfig("invalid"), DEFAULT_CONFIG);
  const clamped = sanitizeConfig({
    maxItemsPerTab: 9999,
    minAudioSizeBytes: -50,
    fetchTimeoutMs: 100,
    theme: "neon",
    filenamePrefix: "  my clip/2026! ",
    allowedHosts: ["  *://*.example.com/* ", "", "*://*.example.com/*"],
  });
  assert.equal(clamped.maxItemsPerTab, 200);
  assert.equal(clamped.minAudioSizeBytes, 0);
  assert.equal(clamped.fetchTimeoutMs, 1000);
  assert.equal(clamped.theme, "dark");
  assert.equal(clamped.filenamePrefix, "my-clip-2026");
  assert.deepEqual(clamped.allowedHosts, ["*://*.example.com/*"]);
});

test("sanitizeFilenamePrefix falls back when empty after cleaning", () => {
  assert.equal(sanitizeFilenamePrefix("///"), DEFAULT_CONFIG.filenamePrefix);
  assert.equal(sanitizeFilenamePrefix("voice_notes"), "voice_notes");
});

test("matchesHostPattern handles match patterns and plain hostnames", () => {
  assert.equal(matchesHostPattern("https://www.facebook.com/foo", "*://*.facebook.com/*"), true);
  assert.equal(matchesHostPattern("https://cdn.fbsbx.com/clip.m4a", "*://*.fbsbx.com/*"), true);
  assert.equal(matchesHostPattern("https://example.org/clip.m4a", "*://*.fbsbx.com/*"), false);
  assert.equal(matchesHostPattern("https://sub.example.com/a", "example.com"), true);
  assert.equal(matchesHostPattern("https://evil-example.com/a", "example.com"), false);
  assert.equal(matchesHostPattern("not-a-url", "*://*.example.com/*"), false);
});

test("matchesAllowedHosts returns false when list is empty", () => {
  assert.equal(matchesAllowedHosts("https://www.facebook.com/", []), false);
});

test("isExcludedUrl and isAudioResponse respect custom exclusions", () => {
  assert.equal(isExcludedUrl("https://a.com/ui/click.mp3", ["/ui/"]), true);
  assert.equal(isAudioResponse("https://a.com/custom/sfx.mp3", "audio/mpeg", ["/custom/"]), false);
  assert.equal(isAudioResponse("https://a.com/voice.mp3", "audio/mpeg", ["/custom/"]), true);
});
