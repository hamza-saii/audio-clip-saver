// Regression tests for saving through the offscreen document:
//  - never a data: URL (Chrome writes an empty 0-byte file above ~2 MB);
//  - blob: URL revoked / document closed only AFTER the download ends;
//  - a cancelled or failed download is reported as an error, not a success;
//  - the document is closed even when sending the chunks fails halfway;
//  - two saves at once do not close the document under each other.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { beforeEach, test } from "node:test";
import { createOffscreenHandler } from "../src/offscreen/handler";
import { ZIP_MIME } from "../src/shared/constants";
import type { OffscreenMessage, OffscreenResponse } from "../src/shared/types";
import { randomBytes } from "./helpers/zip-reader";

type DownloadOpts = { url: string; filename?: string; saveAs?: boolean };

interface FakeChrome {
  downloads: DownloadOpts[];
  blobBytes: Map<string, Uint8Array>;
  revoked: string[];
  closed: number;
  messages: OffscreenMessage[];
  downloadShouldThrow: boolean;
  /** How the download ends: "complete" or "interrupted" with an error code. */
  endState: { state: "complete" | "interrupted"; error?: string };
  failChunkIndex: number | null;
  docOpen: boolean;
}

let fake: FakeChrome;
const originalRevoke = URL.revokeObjectURL.bind(URL);

function installChrome() {
  fake = {
    downloads: [],
    blobBytes: new Map(),
    revoked: [],
    closed: 0,
    messages: [],
    downloadShouldThrow: false,
    endState: { state: "complete" },
    failChunkIndex: null,
    docOpen: false,
  };
  const handle = createOffscreenHandler();
  const listeners = new Set<(d: chrome.downloads.DownloadDelta) => void>();
  let nextId = 1;

  URL.revokeObjectURL = (u: string) => {
    fake.revoked.push(u);
    originalRevoke(u);
  };

  (globalThis as unknown as { chrome: unknown }).chrome = {
    runtime: {
      ContextType: { OFFSCREEN_DOCUMENT: "OFFSCREEN_DOCUMENT" },
      getURL: (p: string) => `chrome-extension://test/${p}`,
      getContexts: async () => (fake.docOpen ? [{}] : []),
      sendMessage: async (msg: OffscreenMessage): Promise<OffscreenResponse> => {
        assert.ok(fake.docOpen, "message sent while the offscreen document is closed");
        fake.messages.push(msg);
        if (msg.type === "zipChunk" && msg.index === fake.failChunkIndex) {
          throw new Error("Receiving end does not exist");
        }
        return handle(msg);
      },
    },
    offscreen: {
      Reason: { BLOBS: "BLOBS" },
      createDocument: async () => {
        fake.docOpen = true;
      },
      closeDocument: async () => {
        fake.closed++;
        fake.docOpen = false;
      },
    },
    downloads: {
      download: async (opts: DownloadOpts) => {
        fake.downloads.push(opts);
        if (fake.downloadShouldThrow) throw new Error("download refused");
        const id = nextId++;
        // Chrome reads the blob while downloading: it must still be valid
        const blob = await fetch(opts.url).then((r) => r.arrayBuffer());
        fake.blobBytes.set(opts.url, new Uint8Array(blob));
        const { state, error } = fake.endState;
        setTimeout(() => {
          listeners.forEach((l) =>
            l({ id, state: { current: state }, ...(error ? { error: { current: error } } : {}) })
          );
        }, 5);
        return id;
      },
      search: async ({ id }: { id: number }) => [{ id, state: "in_progress" }],
      onChanged: {
        addListener: (l: (d: chrome.downloads.DownloadDelta) => void) => listeners.add(l),
        removeListener: (l: (d: chrome.downloads.DownloadDelta) => void) => listeners.delete(l),
      },
    },
  };
}

beforeEach(installChrome);

const client = () => import("../src/background/offscreen-client");

test("large ZIP (> 2 MB) is downloaded through blob:, never data:, bytes intact", async () => {
  const { saveBytesViaOffscreen } = await client();
  const zip = randomBytes(7 * 1024 * 1024 + 5);
  await saveBytesViaOffscreen(zip, "audio-clip-x.zip", ZIP_MIME, true);

  assert.equal(fake.downloads.length, 1, "a single download");
  const dl = fake.downloads[0];
  assert.ok(dl.url.startsWith("blob:"), `unexpected URL: ${dl.url.slice(0, 30)}`);
  assert.equal(dl.filename, "audio-clip-x.zip");
  assert.equal(dl.saveAs, true);
  assert.deepEqual(fake.blobBytes.get(dl.url), zip, "downloaded bytes match the archive");
  assert.ok(fake.messages.filter((m) => m.type === "zipChunk").length > 1, "sent in chunks");
});

test("single file: blob: URL, given MIME type and saveAs: false", async () => {
  const { saveBytesViaOffscreen } = await client();
  const bytes = randomBytes(3 * 1024 * 1024);
  await saveBytesViaOffscreen(bytes, "a.m4a", "audio/mp4", false);
  const dl = fake.downloads[0];
  assert.ok(dl.url.startsWith("blob:"));
  assert.equal(dl.saveAs, false);
  assert.deepEqual(fake.blobBytes.get(dl.url), bytes);
});

test("cleanup: URL revoked and document closed AFTER the download ends", async () => {
  const { saveBytesViaOffscreen } = await client();
  await saveBytesViaOffscreen(randomBytes(1000), "a.zip", ZIP_MIME, true);
  assert.deepEqual(fake.revoked, [fake.downloads[0].url]);
  assert.equal(fake.closed, 1);
});

test("cleanup even when chrome.downloads.download throws", async () => {
  const { saveBytesViaOffscreen } = await client();
  fake.downloadShouldThrow = true;
  await assert.rejects(saveBytesViaOffscreen(randomBytes(1000), "a.zip", ZIP_MIME, true));
  assert.equal(fake.revoked.length, 1);
  assert.equal(fake.closed, 1);
});

test("a cancelled 'Save as' dialog is an error, not a success", async () => {
  const { saveBytesViaOffscreen } = await client();
  fake.endState = { state: "interrupted", error: "USER_CANCELED" };
  await assert.rejects(
    saveBytesViaOffscreen(randomBytes(1000), "a.zip", ZIP_MIME, true),
    /cancelled/
  );
  assert.equal(fake.closed, 1);
});

test("an interrupted download (disk full...) is an error with its reason", async () => {
  const { saveBytesViaOffscreen } = await client();
  fake.endState = { state: "interrupted", error: "FILE_NO_SPACE" };
  await assert.rejects(
    saveBytesViaOffscreen(randomBytes(1000), "a.zip", ZIP_MIME, true),
    /FILE_NO_SPACE/
  );
});

test("the document is closed when sending a chunk fails halfway", async () => {
  const { saveBytesViaOffscreen } = await client();
  fake.failChunkIndex = 1;
  await assert.rejects(
    saveBytesViaOffscreen(randomBytes(7 * 1024 * 1024), "a.zip", ZIP_MIME, true)
  );
  assert.equal(fake.downloads.length, 0);
  assert.equal(fake.closed, 1);
  assert.equal(fake.docOpen, false);
});

test("two saves at once: the document stays open until the last one ends", async () => {
  const { saveBytesViaOffscreen } = await client();
  const a = randomBytes(4000, 1);
  const b = randomBytes(5000, 2);
  await Promise.all([
    saveBytesViaOffscreen(a, "a.m4a", "audio/mp4", false),
    saveBytesViaOffscreen(b, "b.m4a", "audio/mp4", false),
  ]);
  assert.equal(fake.closed, 1, "closed once, after both downloads");
  const byName = new Map(fake.downloads.map((d) => [d.filename, fake.blobBytes.get(d.url)]));
  assert.deepEqual(byName.get("a.m4a"), a);
  assert.deepEqual(byName.get("b.m4a"), b);
});

test("static guard: no data: URL download in the background, no download from the popup", async () => {
  for (const f of [
    "src/background/index.ts",
    "src/background/bulk.ts",
    "src/background/offscreen-client.ts",
  ]) {
    assert.doesNotMatch(await readFile(f, "utf8"), /url:\s*`data:/, `${f} downloads a data: URL`);
  }
  // The popup closes when it loses focus and only gets data: URLs from the page:
  // every download goes through the service worker.
  assert.doesNotMatch(
    await readFile("src/popup/popup.ts", "utf8"),
    /chrome\.downloads\.download/,
    "popup.ts must not call chrome.downloads.download"
  );
});
