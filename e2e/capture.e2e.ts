// Capture, in a real Chromium with the built extension: what gets listed, what is
// ignored, per-tab lists, the list limit and the capture settings.

import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { DEFAULT_EXCLUDED_URL_PATTERNS } from "../src/shared/constants";
import { launch, waitFor, type Harness } from "./harness";
import { blobClip, fetchClip, mseClip, serveClip } from "./clips";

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

test("a voice clip fetched in byte ranges is listed once, as the whole file", async () => {
  const { page, tabId } = await h.openChat();
  const url = serveClip(h, "https://cdn.fbsbx.com/v/t59/audioclip-1.mp4", 4000, 1, "audio/mp4");
  await fetchClip(page, `${url}?bytestart=0&byteend=1999`);
  await fetchClip(page, `${url}?bytestart=2000&byteend=3999`);

  const [item] = await h.waitForItems(tabId, 1);
  assert.equal(item.source, "net");
  assert.equal(item.source === "net" ? item.url : "", url);
  assert.equal(item.ext, "m4a");
  // Stays at one entry: the second segment did not add another
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((await h.items(tabId)).length, 1);
});

test("network audio is recognized by its MIME type and named by its format", async () => {
  const { page, tabId } = await h.openChat();
  await fetchClip(page, serveClip(h, "https://video.xx.fbcdn.net/v/a1", 3000, 2, "audio/mpeg"));
  await fetchClip(page, serveClip(h, "https://video.xx.fbcdn.net/v/a2", 3000, 3, "audio/ogg"));
  await fetchClip(page, serveClip(h, "https://video.xx.fbcdn.net/v/a3", 3000, 4, "audio/webm"));
  const items = await h.waitForItems(tabId, 3);
  assert.deepEqual(
    items.map((it) => it.ext),
    ["webm", "ogg", "mp3"]
  );
});

test("UI sounds, tiny probes, videos and failed responses are ignored", async () => {
  const { page, tabId } = await h.openChat();
  const excluded = DEFAULT_EXCLUDED_URL_PATTERNS[0]; // "static.xx.fbcdn.net/rsrc.php"
  await fetchClip(page, serveClip(h, `https://${excluded}/v3/pop.mp3`, 3000, 5, "audio/mpeg"));
  await fetchClip(page, serveClip(h, "https://video.xx.fbcdn.net/v/tiny", 200, 6, "audio/mpeg"));
  await fetchClip(
    page,
    serveClip(h, "https://video.xx.fbcdn.net/v/clip.mp4", 3000, 7, "video/mp4")
  );
  const broken = serveClip(h, "https://cdn.fbsbx.com/v/audioclip-404.mp4", 3000, 8, "audio/mp4");
  h.sites.setMode(broken, "error");
  await fetchClip(page, broken);
  // A valid clip last: once it is listed, the earlier responses were all processed
  await fetchClip(
    page,
    serveClip(h, "https://cdn.fbsbx.com/v/audioclip-ok.mp4", 3000, 9, "audio/mp4")
  );

  const items = await h.waitForItems(tabId, 1);
  assert.equal(items[0].key, "https://cdn.fbsbx.com/v/audioclip-ok.mp4");
});

test("a decrypted voice message (blob in the page) is listed, recognized from its bytes", async () => {
  const { page, tabId } = await h.openChat();
  // No MIME type on the blob, as with decrypted messages: the WAV header tells
  await blobClip(page, 50_000, 11);
  const [item] = await h.waitForItems(tabId, 1);
  assert.equal(item.source, "page");
  assert.equal(item.source === "page" ? item.via : "", "blob");
  assert.equal(item.ext, "wav");
  assert.equal(item.size, 50_000);
});

test("the audio track of a MediaSource stream is listed once all its segments are in", async () => {
  const { page, tabId } = await h.openChat();
  await mseClip(page, 'audio/webm; codecs="opus"', [3000, 2000, 1000], 21);
  const [item] = await h.waitForItems(tabId, 1);
  assert.equal(item.source === "page" ? item.via : "", "mse");
  assert.equal(item.ext, "webm");
  assert.equal(item.size, 6000);
});

test("each tab has its own list, its own badge, and loses it when closed", async () => {
  const a = await h.openChat();
  await fetchClip(
    a.page,
    serveClip(h, "https://cdn.fbsbx.com/v/audioclip-a.mp4", 3000, 31, "audio/mp4")
  );
  const b = await h.openChat();
  await fetchClip(
    b.page,
    serveClip(h, "https://cdn.fbsbx.com/v/audioclip-b1.mp4", 3000, 32, "audio/mp4")
  );
  await fetchClip(
    b.page,
    serveClip(h, "https://cdn.fbsbx.com/v/audioclip-b2.mp4", 3000, 33, "audio/mp4")
  );

  assert.equal(
    (await h.waitForItems(a.tabId, 1))[0].key,
    "https://cdn.fbsbx.com/v/audioclip-a.mp4"
  );
  assert.equal((await h.waitForItems(b.tabId, 2)).length, 2);
  assert.equal(await h.badge(a.tabId), "1");
  assert.equal(await h.badge(b.tabId), "2");

  await b.page.close();
  await waitFor(
    "closed tab's list to be removed",
    () => h.items(b.tabId),
    (l) => l.length === 0
  );
  assert.equal((await h.items(a.tabId)).length, 1);
});

test("the list keeps only the newest clips (maxItemsPerTab)", async () => {
  await h.setConfig({ maxItemsPerTab: 3 });
  const { page, tabId } = await h.openChat();
  for (let i = 1; i <= 5; i++) {
    await fetchClip(
      page,
      serveClip(h, `https://cdn.fbsbx.com/v/audioclip-${String(i)}.mp4`, 3000, 40 + i, "audio/mp4")
    );
  }
  await waitFor(
    "the newest clip",
    () => h.items(tabId),
    (l) => l[0]?.key.endsWith("audioclip-5.mp4") ?? false
  );
  assert.deepEqual(
    (await h.items(tabId)).map((it) => it.key.replace(/.*audioclip-/, "")),
    ["5.mp4", "4.mp4", "3.mp4"]
  );
});

test("capture settings: network capture off keeps page capture, and the reverse", async () => {
  await h.setConfig({ captureNetwork: false });
  let chat = await h.openChat();
  await fetchClip(
    chat.page,
    serveClip(h, "https://cdn.fbsbx.com/v/audioclip-n1.mp4", 3000, 51, "audio/mp4")
  );
  await blobClip(chat.page, 20_000, 52);
  let items = await h.waitForItems(chat.tabId, 1);
  assert.equal(items[0].source, "page");

  await h.reset();
  await h.setConfig({ capturePage: false });
  chat = await h.openChat();
  await blobClip(chat.page, 20_000, 53);
  await fetchClip(
    chat.page,
    serveClip(h, "https://cdn.fbsbx.com/v/audioclip-n2.mp4", 3000, 54, "audio/mp4")
  );
  items = await h.waitForItems(chat.tabId, 1);
  assert.equal(items[0].source, "net");
  // The blob came first: give it time to show up if it was (wrongly) captured
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await h.items(chat.tabId)).length, 1);
});

test("sites removed from the allowed list are not captured", async () => {
  await h.setConfig({ allowedHosts: ["*://*.facebook.com/*"] });
  const { page, tabId } = await h.openChat();
  await fetchClip(
    page,
    serveClip(h, "https://cdn.fbsbx.com/v/audioclip-x.mp4", 3000, 61, "audio/mp4")
  );
  await blobClip(page, 20_000, 62);
  await new Promise((r) => setTimeout(r, 800));
  assert.deepEqual(await h.items(tabId), []);
});
