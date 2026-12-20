import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formatDuration, matchesClipFilter, uniqueExtensions } from "../src/shared/format";
import { CURRENT_RELEASE, ROADMAP_GROUPS } from "../src/shared/roadmap";
import type { AudioItem } from "../src/shared/types";

const ITEMS: AudioItem[] = [
  {
    key: "page:0:a",
    source: "page",
    id: "a",
    frameId: 0,
    via: "blob",
    ext: "m4a",
    contentType: "audio/mp4",
    size: 1000,
    time: "12:00:00",
    stamp: "20261220120000",
  },
  {
    key: "https://cdn.example.com/b.mp3",
    source: "net",
    url: "https://cdn.example.com/b.mp3",
    ext: "mp3",
    contentType: "audio/mpeg",
    size: 2000,
    time: "12:01:00",
    stamp: "20261220120100",
  },
  {
    key: "page:0:c",
    source: "page",
    id: "c",
    frameId: 0,
    via: "mse",
    ext: "m4a",
    contentType: "audio/mp4",
    size: 3000,
    time: "12:02:00",
    stamp: "20261220120200",
  },
];

test("formatDuration formats seconds, minutes, hours, and rejects invalid values", () => {
  assert.equal(formatDuration(0), "0:00");
  assert.equal(formatDuration(18.9), "0:18");
  assert.equal(formatDuration(84), "1:24");
  assert.equal(formatDuration(3725), "1:02:05");
  assert.equal(formatDuration(-5), "");
  assert.equal(formatDuration(Number.NaN), "");
  assert.equal(formatDuration(Number.POSITIVE_INFINITY), "");
});

test("matchesClipFilter filters by extension and source", () => {
  assert.equal(matchesClipFilter(ITEMS[0], { ext: "all", source: "all" }), true);
  assert.equal(matchesClipFilter(ITEMS[0], { ext: "mp3", source: "all" }), false);
  assert.equal(matchesClipFilter(ITEMS[1], { ext: "mp3", source: "net" }), true);
  assert.equal(matchesClipFilter(ITEMS[0], { ext: "m4a", source: "page" }), true);
  assert.equal(matchesClipFilter(ITEMS[2], { ext: "m4a", source: "page" }), false);
  assert.equal(matchesClipFilter(ITEMS[2], { ext: "m4a", source: "mse" }), true);
});

test("uniqueExtensions returns sorted unique lowercase extensions", () => {
  assert.deepEqual(uniqueExtensions(ITEMS), ["m4a", "mp3"]);
});

test("What's New page: the current release is the version in package.json", () => {
  // Bug: features not yet published were presented as part of the latest release
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  assert.equal(CURRENT_RELEASE.version, pkg.version);
  const unreleased = ROADMAP_GROUPS.find((group) => group.id === "unreleased");
  assert.ok(unreleased, "unreleased features need their own group");
});
