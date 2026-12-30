// Regression tests for download orchestration:
//  - every selected audio ends up in the archive, or is reported as failed
//    (bug: "it did not download everything");
//  - a single download per batch (bug: one "Save as" dialog per file);
//  - an audio that never answers cannot stall the batch;
//  - a second request while one runs gets an answer instead of silence;
//  - single "page" audio downloads go through saveBytes (blob:), not a data: URL.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createBulkRunner,
  runBulkDownload,
  runSingleDownload,
  type DownloadDeps,
} from "../src/background/bulk";
import type { AudioItem, DownloadTarget } from "../src/shared/types";
import { randomBytes, readZip } from "./helpers/zip-reader";

function makeItems(): AudioItem[] {
  // Storage order: newest first
  return [
    {
      key: "page:0:c",
      source: "page",
      id: "c",
      frameId: 0,
      via: "blob",
      ext: "m4a",
      contentType: "audio/mp4",
      size: 0,
      time: "",
      stamp: "20261219090003",
    },
    {
      key: "https://x.fbcdn.net/b",
      source: "net",
      url: "https://x.fbcdn.net/b",
      ext: "mp3",
      contentType: "audio/mpeg",
      size: 0,
      time: "",
      stamp: "20261219090002",
    },
    {
      key: "page:0:a",
      source: "page",
      id: "a",
      frameId: 0,
      via: "mse",
      ext: "m4a",
      contentType: "audio/mp4",
      size: 0,
      time: "",
      stamp: "20261219090001",
    },
  ];
}

/** Targets as the popup sends them: numbers shown to the user (#1 = oldest). */
function allTargets(items = makeItems()): DownloadTarget[] {
  return items.map((it, idx) => ({ key: it.key, n: items.length - idx }));
}

interface DepsOpts {
  fail?: string[];
  hang?: string[];
  size?: number;
  items?: AudioItem[];
}

function makeDeps(opts: DepsOpts = {}) {
  const items = opts.items ?? makeItems();
  const saves: { bytes: Uint8Array; filename: string; mime: string; saveAs: boolean }[] = [];
  const urlDownloads: { url: string; filename: string }[] = [];
  const progress: { tabId: number; text: string; done?: boolean }[] = [];
  const bytesFor = (key: string) =>
    randomBytes(opts.size ?? 2000, key.length + key.charCodeAt(key.length - 1));

  const deps: DownloadDeps = {
    getItems: async () => items,
    fetchBytes: (_tab, item) => {
      if (opts.hang?.includes(item.key)) return new Promise(() => {});
      if (opts.fail?.includes(item.key)) return Promise.reject(new Error("boom"));
      return Promise.resolve(bytesFor(item.key));
    },
    saveBytes: async (bytes, filename, mime, saveAs) => {
      saves.push({ bytes, filename, mime, saveAs });
    },
    downloadUrl: async (url, filename) => {
      urlDownloads.push({ url, filename });
    },
    progress: (tabId, text, done) => progress.push({ tabId, text, done }),
    stamp: () => "20261219100000",
    fetchTimeoutMs: 50,
  };
  return { deps, items, saves, urlDownloads, progress, bytesFor };
}

test("every selected audio is in a single ZIP", async () => {
  const { deps, items, saves, bytesFor } = makeDeps();
  const res = await runBulkDownload(1, allTargets(), deps);

  assert.equal(saves.length, 1, "a single download per batch");
  assert.equal(saves[0].filename, "audio-clip-20261219100000.zip");
  assert.equal(saves[0].mime, "application/zip");
  assert.equal(saves[0].saveAs, true);
  const entries = readZip(saves[0].bytes);
  assert.deepEqual(entries.map((e) => e.name).sort(), [
    "audio-clip-20261219090001-1.m4a",
    "audio-clip-20261219090002-2.mp3",
    "audio-clip-20261219090003-3.m4a",
  ]);
  for (const item of items) {
    const e = entries.find((x) => x.name.startsWith(`audio-clip-${item.stamp}-`));
    assert.deepEqual(e?.data, bytesFor(item.key));
  }
  assert.deepEqual(res, { saved: 3, failed: [] });
});

test("only the selected audios are included", async () => {
  const { deps, saves } = makeDeps();
  await runBulkDownload(1, [{ key: "page:0:a", n: 1 }], deps);
  assert.deepEqual(
    readZip(saves[0].bytes).map((e) => e.name),
    ["audio-clip-20261219090001-1.m4a"]
  );
});

test("one failure does not stop the others and is reported", async () => {
  const { deps, saves, progress } = makeDeps({ fail: ["https://x.fbcdn.net/b"] });
  const res = await runBulkDownload(1, allTargets(), deps);
  assert.equal(readZip(saves[0].bytes).length, 2);
  assert.deepEqual(res.failed, ["#2"]);
  const last = progress.at(-1)!;
  assert.equal(last.done, true);
  assert.match(last.text, /failed: #2/);
});

test("a selected audio evicted from the list since the popup render is reported, with the popup's number", async () => {
  // The popup showed 4 items (#4 = newest); the oldest one (#1) was evicted since
  const { deps, saves, progress } = makeDeps();
  const targets: DownloadTarget[] = [
    { key: "page:0:c", n: 4 },
    { key: "https://x.fbcdn.net/b", n: 3 },
    { key: "page:0:a", n: 2 },
    { key: "page:0:evicted", n: 1 },
  ];
  const res = await runBulkDownload(1, targets, deps);
  assert.deepEqual(res, { saved: 3, failed: ["#1"] });
  // File names use the numbers the user saw, not numbers recomputed from the current list
  assert.deepEqual(
    readZip(saves[0].bytes)
      .map((e) => e.name)
      .sort(),
    [
      "audio-clip-20261219090001-2.m4a",
      "audio-clip-20261219090002-3.mp3",
      "audio-clip-20261219090003-4.m4a",
    ]
  );
  assert.match(progress.at(-1)!.text, /failed: #1/);
});

test("an audio that never answers times out instead of stalling the batch", async () => {
  const { deps, saves } = makeDeps({ hang: ["page:0:c"] });
  const res = await runBulkDownload(1, allTargets(), deps);
  assert.deepEqual(res, { saved: 2, failed: ["#3"] });
  assert.equal(saves.length, 1);
});

test("no audio fetched: no download, final message", async () => {
  const { deps, saves, progress } = makeDeps({ fail: makeItems().map((i) => i.key) });
  await runBulkDownload(1, allTargets(), deps);
  assert.equal(saves.length, 0);
  assert.equal(progress.at(-1)!.done, true);
});

test("large batch (> 2 MB): the full archive is handed over intact", async () => {
  const { deps, saves } = makeDeps({ size: 1024 * 1024 });
  await runBulkDownload(1, allTargets(), deps);
  assert.ok(saves[0].bytes.length > 3 * 1024 * 1024);
  assert.equal(readZip(saves[0].bytes).length, 3);
});

test("runner: a second request while one runs gets an answer for its own tab", async () => {
  const { deps, progress } = makeDeps({ hang: ["page:0:c"] });
  const start = createBulkRunner(() => deps);
  const first = start(1, allTargets());
  await start(2, allTargets());
  const busy = progress.find((p) => p.tabId === 2);
  assert.ok(busy, "tab 2 got a message");
  assert.equal(busy.done, true);
  assert.match(busy.text, /already running/);
  await first;
  // Once finished, a new request runs normally
  await start(2, [{ key: "page:0:a", n: 1 }]);
  assert.match(progress.at(-1)!.text, /1 audio file\(s\) in the ZIP/);
});

test("runner: an unexpected error is reported and frees the runner", async () => {
  const { deps, progress } = makeDeps();
  deps.saveBytes = () => Promise.reject(new Error("download cancelled"));
  const start = createBulkRunner(() => deps);
  await start(1, allTargets());
  assert.equal(progress.at(-1)!.text, "Error: download cancelled");
  deps.saveBytes = async () => {};
  await start(1, allTargets());
  assert.match(progress.at(-1)!.text, /3 audio file\(s\)/);
});

test("single page audio: saved through saveBytes (blob:), not a URL", async () => {
  const { deps, saves, urlDownloads, bytesFor } = makeDeps();
  const res = await runSingleDownload(1, { key: "page:0:c", n: 3 }, deps);
  assert.deepEqual(res, { ok: true });
  assert.equal(urlDownloads.length, 0);
  assert.equal(saves.length, 1);
  assert.equal(saves[0].filename, "audio-clip-20261219090003-3.m4a");
  assert.equal(saves[0].mime, "audio/mp4");
  assert.equal(saves[0].saveAs, false);
  assert.deepEqual(saves[0].bytes, bytesFor("page:0:c"));
});

test("single network audio: its http URL is downloaded directly", async () => {
  const { deps, saves, urlDownloads } = makeDeps();
  const res = await runSingleDownload(1, { key: "https://x.fbcdn.net/b", n: 2 }, deps);
  assert.deepEqual(res, { ok: true });
  assert.equal(saves.length, 0);
  assert.deepEqual(urlDownloads, [
    { url: "https://x.fbcdn.net/b", filename: "audio-clip-20261219090002-2.mp3" },
  ]);
});

test("single download: errors and missing audios are returned, never thrown", async () => {
  const { deps } = makeDeps({ hang: ["page:0:c"] });
  assert.deepEqual(await runSingleDownload(1, { key: "gone", n: 9 }, deps), {
    ok: false,
    error: "this audio is no longer in the list",
  });
  const res = await runSingleDownload(1, { key: "page:0:c", n: 3 }, deps);
  assert.equal(res.ok, false);
  assert.match(!res.ok ? res.error : "", /timed out/);
});

// "✓ Saved" flag: set only for audios really saved, and never turns a saved file into an error.

function recordMarks(deps: DownloadDeps) {
  const marks: { tabId: number; keys: string[] }[] = [];
  deps.markDownloaded = async (tabId, keys) => {
    marks.push({ tabId, keys });
  };
  return marks;
}

test("bulk: only the audios put in the saved ZIP are marked as saved", async () => {
  const { deps } = makeDeps({ fail: ["https://x.fbcdn.net/b"] });
  const marks = recordMarks(deps);
  await runBulkDownload(4, allTargets(), deps);
  assert.deepEqual(marks, [{ tabId: 4, keys: ["page:0:c", "page:0:a"] }]);
});

test("bulk: nothing is marked when the ZIP download is interrupted", async () => {
  const { deps } = makeDeps();
  const marks = recordMarks(deps);
  deps.saveBytes = () => Promise.reject(new Error("download cancelled"));
  await assert.rejects(runBulkDownload(4, allTargets(), deps), /download cancelled/);
  assert.deepEqual(marks, []);
});

test("single: marked after success, not after a failure", async () => {
  const { deps } = makeDeps({ fail: ["page:0:a"] });
  const marks = recordMarks(deps);
  assert.deepEqual(await runSingleDownload(4, { key: "page:0:c", n: 3 }, deps), { ok: true });
  assert.equal((await runSingleDownload(4, { key: "page:0:a", n: 1 }, deps)).ok, false);
  assert.deepEqual(marks, [{ tabId: 4, keys: ["page:0:c"] }]);
});

test("a failure to store the saved flag never reports a saved file as an error", async () => {
  const { deps, progress } = makeDeps();
  deps.markDownloaded = () => Promise.reject(new Error("storage full"));
  assert.deepEqual(await runSingleDownload(1, { key: "page:0:c", n: 3 }, deps), { ok: true });
  const res = await runBulkDownload(1, allTargets(), deps);
  assert.deepEqual(res, { saved: 3, failed: [] });
  assert.match(progress.at(-1)!.text, /3 audio file\(s\)/);
});

test("runner: each run reads the current settings", async () => {
  const { deps } = makeDeps();
  const names: string[] = [];
  deps.saveBytes = async (_bytes, filename) => {
    names.push(filename);
  };
  let prefix = "first";
  const start = createBulkRunner(() => ({ ...deps, filenamePrefix: prefix }));
  await start(1, [{ key: "page:0:a", n: 1 }]);
  prefix = "second";
  await start(1, [{ key: "page:0:a", n: 1 }]);
  assert.match(names[0], /^first-/);
  assert.match(names[1], /^second-/);
});

// Problem reports: each failure reaches onError with its reason, not only its number.

function recordErrors(deps: DownloadDeps) {
  const errors: { where: string; message: string }[] = [];
  deps.onError = (where, message) => errors.push({ where, message });
  return errors;
}

test("bulk: each failed, timed-out or evicted audio is reported with its reason", async () => {
  const { deps } = makeDeps({ fail: ["https://x.fbcdn.net/b"], hang: ["page:0:a"] });
  const errors = recordErrors(deps);
  await runBulkDownload(1, [...allTargets(), { key: "page:0:evicted", n: 4 }], deps);
  assert.deepEqual(errors, [
    { where: "bulk", message: "#2: boom" },
    { where: "bulk", message: "#1: fetching audio: timed out after 50 ms" },
    { where: "bulk", message: "#4: this audio is no longer in the list" },
  ]);
});

test("bulk: a successful run reports no error", async () => {
  const { deps } = makeDeps();
  const errors = recordErrors(deps);
  await runBulkDownload(1, allTargets(), deps);
  assert.deepEqual(errors, []);
});

test("runner: an unexpected error is reported to onError too", async () => {
  const { deps } = makeDeps();
  const errors = recordErrors(deps);
  deps.saveBytes = () => Promise.reject(new Error("download interrupted: USER_CANCELED"));
  await createBulkRunner(() => deps)(1, allTargets());
  assert.deepEqual(errors, [{ where: "bulk", message: "download interrupted: USER_CANCELED" }]);
});

test("single download: missing and failed audios are reported with the popup's number", async () => {
  const { deps } = makeDeps({ fail: ["page:0:c"] });
  const errors = recordErrors(deps);
  await runSingleDownload(1, { key: "gone", n: 9 }, deps);
  await runSingleDownload(1, { key: "page:0:c", n: 3 }, deps);
  await runSingleDownload(1, { key: "page:0:a", n: 1 }, deps);
  assert.deepEqual(errors, [
    { where: "download", message: "#9: this audio is no longer in the list" },
    { where: "download", message: "#3: boom" },
  ]);
});
