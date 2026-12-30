import assert from "node:assert/strict";
import { test } from "node:test";
import { isAudioResponse } from "../src/background/audio-detect";
import {
  CONFIG_LIMITS,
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

test("sanitizeConfig: every numeric setting is clamped to CONFIG_LIMITS", () => {
  const low = sanitizeConfig({ maxItemsPerTab: -5, minAudioSizeBytes: -1, fetchTimeoutMs: 0 });
  const high = sanitizeConfig({
    maxItemsPerTab: 1e9,
    minAudioSizeBytes: 1e12,
    fetchTimeoutMs: 1e9,
  });
  for (const key of Object.keys(CONFIG_LIMITS) as (keyof typeof CONFIG_LIMITS)[]) {
    assert.equal(low[key], CONFIG_LIMITS[key].min, `${key} min`);
    assert.equal(high[key], CONFIG_LIMITS[key].max, `${key} max`);
  }
});

test("sanitizeConfig: non-boolean flags fall back to the defaults", () => {
  const cfg = sanitizeConfig({ captureNetwork: "no", capturePage: 0, saveAsBulk: null });
  assert.equal(cfg.captureNetwork, DEFAULT_CONFIG.captureNetwork);
  assert.equal(cfg.capturePage, DEFAULT_CONFIG.capturePage);
  assert.equal(cfg.saveAsBulk, DEFAULT_CONFIG.saveAsBulk);
});

test("matchesHostPattern: a compiled pattern gives the same answer on every call", () => {
  const pattern = "*://*.fbcdn.net/*";
  for (let i = 0; i < 3; i++) {
    assert.equal(matchesHostPattern("https://video.xx.fbcdn.net/v/a.mp4", pattern), true);
    assert.equal(matchesHostPattern("https://evil.example/fbcdn.net", pattern), false);
  }
});
