import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clipInfoText,
  clipOrigin,
  formatDuration,
  formatSize,
  matchesClipFilter,
  timeFields,
  toAudioItems,
  uniqueExtensions,
} from "../src/shared/format";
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

test("timeFields: list time and a UTC stamp for file names", () => {
  const fields = timeFields(new Date("2026-12-29T09:05:07Z"));
  assert.equal(fields.stamp, "20261229090507");
  assert.match(fields.time, /^\d{2}:05:07$/);
});

test("toAudioItems: anything that is not a list is empty", () => {
  assert.deepEqual(toAudioItems(undefined), []);
  assert.deepEqual(toAudioItems({ a: 1 }), []);
  assert.equal(toAudioItems([{ key: "a" }]).length, 1);
});

test("formatSize: KB under 1 MB, MB with two decimals, empty when unknown", () => {
  assert.equal(formatSize(0), "");
  assert.equal(formatSize(421888), "412 KB");
  assert.equal(formatSize(1300234), "1.24 MB");
});

test("clipOrigin: network, video (MSE) or page", () => {
  const [page, net, mse] = ["blob", "net", "mse"].map((kind) =>
    ITEMS.find((it) =>
      kind === "net" ? it.source === "net" : it.source === "page" && it.via === kind
    )
  );
  assert.ok(page && net && mse, "fixtures cover the three origins");
  assert.equal(clipOrigin(page), "page");
  assert.equal(clipOrigin(net), "network");
  assert.equal(clipOrigin(mse), "video");
});

test("clipInfoText: number, time, format, size, origin and duration; empty parts skipped", () => {
  const item = { ...ITEMS[0], time: "14:22:08", ext: "m4a", size: 421888 };
  const origin = clipOrigin(item);
  assert.equal(clipInfoText(item, 3, "0:18"), `#3 · 14:22:08 · M4A · 412 KB · ${origin} · 0:18`);
  assert.equal(clipInfoText({ ...item, size: 0 }, 3), `#3 · 14:22:08 · M4A · ${origin}`);
});
