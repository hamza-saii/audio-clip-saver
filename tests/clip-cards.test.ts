// Regression tests for the popup / side panel list updates.
// Bug: every chrome.storage.session change (new capture, "saved" flag) rebuilt every
// card, which stopped the preview being played, dropped loaded previews and cleared
// the checkboxes. Existing cards must be reused.

import assert from "node:assert/strict";
import { test } from "node:test";
import { ClipCardCache, numberClips, type ClipCard } from "../src/popup/clip-cards";
import type { ClipFilter } from "../src/shared/format";
import type { AudioItem } from "../src/shared/types";

const ALL: ClipFilter = { ext: "all", source: "all" };

function pageItem(id: string, extra: Partial<AudioItem> = {}): AudioItem {
  return {
    key: `page:0:${id}`,
    source: "page",
    id,
    frameId: 0,
    via: "blob",
    ext: "m4a",
    contentType: "audio/mp4",
    size: 0,
    time: "",
    stamp: "",
    ...extra,
  } as AudioItem;
}

class FakeCard implements ClipCard {
  updates: { item: AudioItem; n: number }[] = [];
  constructor(
    public item: AudioItem,
    public n: number
  ) {}
  update(item: AudioItem, n: number): void {
    this.item = item;
    this.n = n;
    this.updates.push({ item, n });
  }
}

function makeCache() {
  const created: FakeCard[] = [];
  const cache = new ClipCardCache<FakeCard>((item, n) => {
    const card = new FakeCard(item, n);
    created.push(card);
    return card;
  });
  return { cache, created };
}

test("numberClips: newest first in storage, #1 is the oldest", () => {
  const items = [pageItem("c"), pageItem("b"), pageItem("a")];
  assert.deepEqual(
    numberClips(items).map(({ item, n }) => [item.key, n]),
    [
      ["page:0:c", 3],
      ["page:0:b", 2],
      ["page:0:a", 1],
    ]
  );
});

test("a new capture reuses the existing cards and creates only the new one", () => {
  const { cache, created } = makeCache();
  const first = cache.sync([pageItem("b"), pageItem("a")], ALL);
  assert.equal(created.length, 2);

  const second = cache.sync([pageItem("c"), pageItem("b"), pageItem("a")], ALL);
  assert.equal(created.length, 3, "only the new clip gets a new card");
  assert.deepEqual(
    second.map((clip) => clip.key),
    ["page:0:c", "page:0:b", "page:0:a"]
  );
  assert.equal(second[1].card, first[0].card, "card of b reused");
  assert.equal(second[2].card, first[1].card, "card of a reused");
  assert.deepEqual(
    second.map((clip) => clip.n),
    [3, 2, 1]
  );
});

test("the saved flag updates the existing card instead of recreating it", () => {
  const { cache, created } = makeCache();
  const [before] = cache.sync([pageItem("a")], ALL);
  const [after] = cache.sync([pageItem("a", { downloaded: true })], ALL);
  assert.equal(created.length, 1);
  assert.equal(after.card, before.card);
  assert.equal(after.card.item.downloaded, true);
});

test("eviction drops the card and renumbers the others", () => {
  const { cache } = makeCache();
  const first = cache.sync([pageItem("c"), pageItem("b"), pageItem("a")], ALL);
  const second = cache.sync([pageItem("c"), pageItem("b")], ALL);
  assert.equal(cache.size, 2);
  assert.equal(second[0].card, first[0].card);
  assert.deepEqual(
    second.map((clip) => clip.n),
    [2, 1]
  );
  assert.equal(first[0].card.n, 2, "the card shows its new number");
});

test("a filtered-out clip keeps its card for when the filter is cleared", () => {
  const { cache, created } = makeCache();
  const items = [pageItem("b", { ext: "mp3" }), pageItem("a")];
  const all = cache.sync(items, ALL);
  const m4aOnly = cache.sync(items, { ext: "m4a", source: "all" });
  assert.deepEqual(
    m4aOnly.map((clip) => [clip.key, clip.n]),
    [["page:0:a", 1]]
  );
  const back = cache.sync(items, ALL);
  assert.equal(created.length, 2);
  assert.equal(back[0].card, all[0].card);
});

test("reset (other tab shown) recreates the cards", () => {
  const { cache, created } = makeCache();
  cache.sync([pageItem("a")], ALL);
  cache.reset();
  cache.sync([pageItem("a")], ALL);
  assert.equal(created.length, 2);
});
