// Downloads, in a real Chromium with the built extension, driven from the popup page:
// files land on disk with the extension's names and the exact bytes, a bulk download
// is ONE ZIP, failures are reported by number, and the offscreen document is closed.

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { after, before, beforeEach, test } from "node:test";
import type { Page } from "playwright";
import { MSG_TYPE } from "../src/shared/constants";
import type { AudioItem, BulkDownloadMessage } from "../src/shared/types";
import { readZip } from "../tests/helpers/zip-reader";
import { launch, waitFor, type Harness } from "./harness";
import { blobClip, clipBytes, fetchClip, mseClip, serveClip, sha256 } from "./clips";

let h: Harness;
before(async () => {
  h = await launch();
});
after(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

const NET_URL = "https://cdn.fbsbx.com/v/t59/audioclip-net.mp4";
const NET_SIZE = 5000;
const NET_SEED = 1;
const BIG_BLOB = 3 * 1024 * 1024; // above Chrome's ~2 MB data: URL limit (AGENTS.md rule 1)

/**
 * AGENTS.md rule 1: bytes are saved through a blob: URL of the offscreen document,
 * never a data: URL. Checked on the address itself: recent Chromium builds save a
 * 3 MB data: URL whole, so the file size alone would not catch the regression.
 */
function assertSavedThroughBlobUrl(url: string): void {
  assert.ok(url.startsWith("blob:chrome-extension://"), `downloaded from ${url.slice(0, 40)}`);
}

function baseName(path: string): string {
  return path.split(/[\\/]/).at(-1) ?? path;
}

function stampOf(items: AudioItem[], key: string): string {
  const item = items.find((it) => it.key === key);
  if (!item) throw new Error(`No clip ${key}`);
  return item.stamp;
}

/** Chat with three clips, one of each kind: #1 network, #2 blob, #3 MediaSource. */
async function chatWithThreeClips(blobSize = 40_000) {
  const chat = await h.openChat();
  await fetchClip(chat.page, serveClip(h, NET_URL, NET_SIZE, NET_SEED, "audio/mp4"));
  await h.waitForItems(chat.tabId, 1);
  const blobSha = await blobClip(chat.page, blobSize, 2);
  await h.waitForItems(chat.tabId, 2);
  const mseSha = await mseClip(chat.page, 'audio/webm; codecs="opus"', [3000, 3000], 3);
  const items = await h.waitForItems(chat.tabId, 3);
  return { chat, items, blobSha, mseSha };
}

function bulkStatus(popup: Page): Promise<string> {
  return popup.locator("#bulkStatus").innerText();
}

async function waitForBulkEnd(popup: Page, pattern: RegExp, timeoutMs = 15_000): Promise<string> {
  return waitFor(
    "bulk status",
    () => bulkStatus(popup),
    (t) => pattern.test(t),
    timeoutMs
  );
}

test("single network clip: saved with the extension's name and the exact bytes", async () => {
  const chat = await h.openChat();
  await fetchClip(chat.page, serveClip(h, NET_URL, NET_SIZE, NET_SEED, "audio/mp4"));
  const [item] = await h.waitForItems(chat.tabId, 1);
  const popup = await h.openPopup(chat.page, 1);

  await popup.locator(".item .dlBtn").click();
  const [file] = await h.waitForDownloads(1);
  assert.equal(file.state, "complete");
  assert.equal(baseName(file.filename), `audio-clip-${item.stamp}-1.m4a`);
  assert.equal(sha256(file.bytes!), sha256(clipBytes(NET_SIZE, NET_SEED)));
  // A regular https URL is downloaded directly: Chrome streams it, no size limit
  assert.equal(file.url, NET_URL);
  // The "saved" badge comes back to the popup
  await popup.locator(".item .savedBadge").waitFor();
});

test("single page clip above 2 MB: saved whole through the offscreen document, which then closes", async () => {
  const chat = await h.openChat();
  const sha = await blobClip(chat.page, BIG_BLOB, 7);
  const [item] = await h.waitForItems(chat.tabId, 1);
  const popup = await h.openPopup(chat.page, 1);

  await popup.locator(".item .dlBtn").click();
  const [file] = await h.waitForDownloads(1);
  assert.equal(file.state, "complete");
  assert.equal(baseName(file.filename), `audio-clip-${item.stamp}-1.wav`);
  assertSavedThroughBlobUrl(file.url);
  assert.equal(file.bytes!.byteLength, BIG_BLOB);
  assert.equal(sha256(file.bytes!), sha);
  await waitFor(
    "offscreen document to close",
    () => h.offscreenCount(),
    (n) => n === 0
  );
});

test("bulk: every clip in ONE ZIP, with the popup's numbers, intact, then marked saved", async () => {
  const { chat, items, blobSha, mseSha } = await chatWithThreeClips(BIG_BLOB);
  const popup = await h.openPopup(chat.page, 3);

  await popup.locator("#dlAllBtn").click();
  assert.match(await waitForBulkEnd(popup, /in the ZIP/), /^3 audio file\(s\) in the ZIP$/);

  const downloads = await h.waitForDownloads(1);
  assert.equal(downloads.length, 1, "a bulk download must produce exactly one file");
  const [zip] = downloads;
  assert.match(baseName(zip.filename), /^audio-clip-\d{14}\.zip$/);
  assertSavedThroughBlobUrl(zip.url);
  const entries = readZip(zip.bytes!); // checks every CRC
  const byName = new Map(entries.map((e) => [e.name, sha256(e.data)]));
  assert.deepEqual(
    [...byName.keys()].sort(),
    [
      `audio-clip-${stampOf(items, NET_URL)}-1.m4a`,
      `audio-clip-${items[1].stamp}-2.wav`,
      `audio-clip-${items[0].stamp}-3.webm`,
    ].sort()
  );
  assert.equal(
    byName.get(`audio-clip-${stampOf(items, NET_URL)}-1.m4a`),
    sha256(clipBytes(NET_SIZE, NET_SEED))
  );
  assert.equal(byName.get(`audio-clip-${items[1].stamp}-2.wav`), blobSha);
  assert.equal(byName.get(`audio-clip-${items[0].stamp}-3.webm`), mseSha);

  if (spawnSync("unzip", ["-v"]).status === 0) {
    const path = join(tmpdir(), `acs-e2e-${String(Date.now())}.zip`);
    writeFileSync(path, zip.bytes!);
    execFileSync("unzip", ["-tq", path]); // throws if unzip finds a problem
  }

  await waitFor(
    "all clips marked saved",
    () => h.items(chat.tabId),
    (list) => list.every((it) => it.downloaded === true)
  );
  await waitFor(
    "offscreen document to close",
    () => h.offscreenCount(),
    (n) => n === 0
  );
});

test("bulk: only the selected clips go in the ZIP", async () => {
  const { chat, items } = await chatWithThreeClips();
  const popup = await h.openPopup(chat.page, 3);
  // Cards are newest first: the second card is #2
  await popup.locator(".item .pick").nth(1).check();
  assert.equal(await popup.locator("#dlAllBtn").innerText(), "Download (1)");

  await popup.locator("#dlAllBtn").click();
  await waitForBulkEnd(popup, /in the ZIP/);
  const [zip] = await h.waitForDownloads(1);
  assert.deepEqual(
    readZip(zip.bytes!).map((e) => e.name),
    [`audio-clip-${items[1].stamp}-2.wav`]
  );
});

test("bulk: a clip that fails is reported by its number, the others are saved", async () => {
  const { chat } = await chatWithThreeClips();
  h.sites.setMode(NET_URL, "error"); // gone from the CDN since it was played
  const popup = await h.openPopup(chat.page, 3);

  await popup.locator("#dlAllBtn").click();
  assert.equal(await waitForBulkEnd(popup, /in the ZIP/), "2 in the ZIP, failed: #1");
  const [zip] = await h.waitForDownloads(1);
  assert.equal(readZip(zip.bytes!).length, 2);
  // The reason is kept for "Report a problem", without the clip's address
  const log = await h.errorLog();
  assert.deepEqual(
    log.map((e) => [e.where, e.message]),
    [["bulk", "#1: HTTP 500"]]
  );
});

test("bulk: a clip that never answers times out instead of blocking the batch", async () => {
  await h.setConfig({ fetchTimeoutMs: 1000 });
  const { chat } = await chatWithThreeClips();
  h.sites.setMode(NET_URL, "hang");
  const popup = await h.openPopup(chat.page, 3);

  await popup.locator("#dlAllBtn").click();
  assert.equal(await waitForBulkEnd(popup, /in the ZIP/), "2 in the ZIP, failed: #1");
  assert.match((await h.errorLog())[0].message, /^#1: fetching audio: timed out after 1000 ms$/);
});

test("bulk: a second request while one runs gets an answer, not silence", async () => {
  await h.setConfig({ fetchTimeoutMs: 3000 });
  const { chat } = await chatWithThreeClips();
  h.sites.setMode(NET_URL, "hang"); // keeps the first run busy for 3 s
  const popup = await h.openPopup(chat.page, 3);
  await popup.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { progress: string[] }).progress = seen;
    chrome.runtime.onMessage.addListener((msg: { type?: string; text?: string }) => {
      if (msg.type === "bulkProgress" && msg.text) seen.push(msg.text);
    });
  });

  await popup.locator("#dlAllBtn").click();
  await waitFor(
    "first run to start",
    () => bulkStatus(popup),
    (t) => t.startsWith("Fetching")
  );
  const second: BulkDownloadMessage = {
    type: MSG_TYPE.BULK_DOWNLOAD,
    tabId: chat.tabId,
    targets: [{ key: NET_URL, n: 1 }],
  };
  await popup.evaluate((msg) => chrome.runtime.sendMessage(msg), second);

  const progress = () =>
    popup.evaluate(() => (window as unknown as { progress: string[] }).progress);
  await waitFor("the 'already running' answer", progress, (p) =>
    p.includes("A bulk download is already running, please wait.")
  );
  // The first run still finishes, with a single ZIP
  await waitFor("first run to end", progress, (p) => p.some((t) => t.includes("in the ZIP")));
  assert.equal((await h.waitForDownloads(1)).length, 1);
});

test("single page clip after the page reloaded: an error in the card, logged for reports", async () => {
  const chat = await h.openChat();
  await blobClip(chat.page, 20_000, 9);
  await h.waitForItems(chat.tabId, 1);
  await chat.page.reload(); // the decrypted audio lived in the page: it is gone
  const popup = await h.openPopup(chat.page, 1);

  await popup.locator(".item .dlBtn").click();
  const status = popup.locator(".item .status");
  await waitFor(
    "error in the card",
    () => status.innerText(),
    (t) => t.startsWith("Error:")
  );
  assert.match(await status.innerText(), /replay/i);
  const [entry] = await waitFor(
    "error log entry",
    () => h.errorLog(),
    (l) => l.length === 1
  );
  assert.equal(entry.where, "download");
  assert.match(entry.message, /^#1: /);
});

test("popup: filters by format and source, and Clear empties the list and the badge", async () => {
  const { chat } = await chatWithThreeClips();
  const popup = await h.openPopup(chat.page, 3);

  await popup.locator("#sourceFilter").selectOption("mse");
  await waitFor(
    "one card",
    () => popup.locator(".item").count(),
    (n) => n === 1
  );
  assert.match(await popup.locator(".item").innerText(), /#3 .* WEBM/);

  await popup.locator("#sourceFilter").selectOption("all");
  await popup.locator("#extFilter").selectOption("wav");
  await waitFor(
    "one card",
    () => popup.locator(".item").count(),
    (n) => n === 1
  );
  assert.match(await popup.locator(".item").innerText(), /#2 .* WAV/);

  await popup.locator("#clearBtn").click();
  await waitFor(
    "empty list",
    () => h.items(chat.tabId),
    (l) => l.length === 0
  );
  assert.equal(await h.badge(chat.tabId), "");
  await popup.getByText("No audio detected on this tab.").waitFor();
});
