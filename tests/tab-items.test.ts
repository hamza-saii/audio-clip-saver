import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createTabItemStore,
  markKeysDownloaded,
  upsertItem,
  type ItemStorage,
} from "../src/background/tab-items";
import type { AudioItem, NewAudioItem } from "../src/shared/types";

const NOW = new Date("2026-12-29T14:31:52Z");

function netItem(key: string, size = 100): NewAudioItem {
  return { key, source: "net", url: key, ext: "m4a", contentType: "audio/mp4", size };
}

/** In-memory storage whose reads resolve late, so overlapping writes would race. */
function fakeStorage(): ItemStorage & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  const later = () => new Promise((resolve) => setTimeout(resolve, 1));
  return {
    data,
    async get(key) {
      await later();
      return { [key]: structuredClone(data[key]) };
    },
    async set(items) {
      await later();
      Object.assign(data, structuredClone(items));
    },
  };
}

test("upsertItem: adds new clips at the top with their capture time", () => {
  const list: AudioItem[] = [];
  upsertItem(list, netItem("a"), 10, NOW);
  upsertItem(list, netItem("b"), 10, NOW);
  assert.deepEqual(
    list.map((it) => it.key),
    ["b", "a"]
  );
  assert.equal(list[0].stamp, "20261229143152");
});

test("upsertItem: another segment of a known clip only updates its size", () => {
  const list: AudioItem[] = [];
  upsertItem(list, netItem("a", 100), 10, NOW);
  upsertItem(list, netItem("a", 900), 10, NOW);
  upsertItem(list, netItem("a", 0), 10, NOW);
  assert.equal(list.length, 1);
  assert.equal(list[0].size, 900, "an unknown size (0) keeps the last one");
});

test("upsertItem: keeps at most maxItems, dropping the oldest", () => {
  const list: AudioItem[] = [];
  for (const key of ["a", "b", "c"]) upsertItem(list, netItem(key), 2, NOW);
  assert.deepEqual(
    list.map((it) => it.key),
    ["c", "b"]
  );
});

test("markKeysDownloaded: flags the given keys and reports a change", () => {
  const list: AudioItem[] = [];
  upsertItem(list, netItem("a"), 10, NOW);
  upsertItem(list, netItem("b"), 10, NOW);
  assert.equal(markKeysDownloaded(list, new Set(["a"])), true);
  assert.equal(markKeysDownloaded(list, new Set(["a"])), false, "already flagged");
  assert.deepEqual(
    list.map((it) => it.downloaded === true),
    [false, true]
  );
});

test("store: captures that arrive together are all kept", async () => {
  const storage = fakeStorage();
  const counts: number[] = [];
  const store = createTabItemStore(storage, {
    maxItems: () => 10,
    onCountChanged: async (_tabId, count) => {
      counts.push(count);
    },
    now: () => NOW,
  });
  await Promise.all([
    store.add(1, netItem("a")),
    store.add(1, netItem("b")),
    store.add(2, netItem("c")),
  ]);
  assert.deepEqual(
    (await store.get(1)).map((it) => it.key),
    ["b", "a"]
  );
  assert.equal((await store.get(2)).length, 1);
  assert.deepEqual(counts, [1, 2, 1]);
});

test("store: maxItems is read on every add", async () => {
  let max = 10;
  const store = createTabItemStore(fakeStorage(), { maxItems: () => max, now: () => NOW });
  await store.add(1, netItem("a"));
  await store.add(1, netItem("b"));
  max = 1;
  await store.add(1, netItem("c"));
  assert.deepEqual(
    (await store.get(1)).map((it) => it.key),
    ["c"]
  );
});

test("store: markDownloaded writes only when a flag changes", async () => {
  const storage = fakeStorage();
  const store = createTabItemStore(storage, { maxItems: () => 10, now: () => NOW });
  await store.add(1, netItem("a"));
  let writes = 0;
  const set = storage.set.bind(storage);
  storage.set = async (items) => {
    writes++;
    await set(items);
  };
  await store.markDownloaded(1, ["a"]);
  await store.markDownloaded(1, ["a"]);
  await store.markDownloaded(1, []);
  assert.equal(writes, 1);
  assert.equal((await store.get(1))[0].downloaded, true);
});

test("store: a tab with nothing stored, or garbage, has an empty list", async () => {
  const storage = fakeStorage();
  const store = createTabItemStore(storage, { maxItems: () => 10 });
  assert.deepEqual(await store.get(5), []);
  storage.data.tab_5 = "garbage";
  assert.deepEqual(await store.get(5), []);
});
