// Extension pages, in a real Chromium with the built extension: settings saved from
// the options page take effect, and "Report a problem" shows the last errors without
// any address and pre-fills each channel.

import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { CONFIG_STORAGE_KEY } from "../src/shared/constants";
import { launch, waitFor, type Harness } from "./harness";
import { fetchClip, serveClip } from "./clips";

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

test("options: saved settings are stored, shown again after a reload, and applied", async () => {
  const options = await h.context.newPage();
  await options.goto(h.extensionUrl("options.html"));
  await options.locator("#maxItemsPerTab").fill("2");
  await options.locator("#saveBtn").click();
  await waitFor(
    "save confirmation",
    () => options.locator("#saveStatus").innerText(),
    (t) => t !== ""
  );
  const stored = await h.worker.evaluate(
    async (key) => (await chrome.storage.sync.get(key))[key] as { maxItemsPerTab?: number },
    CONFIG_STORAGE_KEY
  );
  assert.equal(stored.maxItemsPerTab, 2);

  await options.reload();
  assert.equal(await options.locator("#maxItemsPerTab").inputValue(), "2");

  // Applied by the service worker without a restart
  const chat = await h.openChat();
  for (let i = 1; i <= 3; i++) {
    await fetchClip(
      chat.page,
      serveClip(h, `https://cdn.fbsbx.com/v/audioclip-${String(i)}.mp4`, 3000, i, "audio/mp4")
    );
  }
  await waitFor(
    "the newest clip",
    () => h.items(chat.tabId),
    (l) => l[0]?.key.endsWith("audioclip-3.mp4") ?? false
  );
  assert.equal((await h.items(chat.tabId)).length, 2);
});

test("options: an out-of-range value is refused by the form, nothing is saved", async () => {
  const options = await h.context.newPage();
  await options.goto(h.extensionUrl("options.html"));
  const field = options.locator("#maxItemsPerTab");
  await field.fill("100000");
  await options.locator("#saveBtn").click();
  // Chrome's form validation (max="200") shows its message instead of submitting
  assert.notEqual(await field.evaluate((el: HTMLInputElement) => el.validationMessage), "");
  await new Promise((r) => setTimeout(r, 300));
  const stored = await h.worker.evaluate(
    async (key) => (await chrome.storage.sync.get(key))[key] as { maxItemsPerTab?: number },
    CONFIG_STORAGE_KEY
  );
  assert.equal(stored.maxItemsPerTab, undefined);
  assert.equal(await options.locator("#saveStatus").innerText(), "");
});

test("popup: the ⚑ button opens the report page", async () => {
  const chat = await h.openChat();
  await fetchClip(
    chat.page,
    serveClip(h, "https://cdn.fbsbx.com/v/audioclip-1.mp4", 3000, 1, "audio/mp4")
  );
  const popup = await h.openPopup(chat.page, 1);
  const [report] = await Promise.all([
    h.context.waitForEvent("page"),
    popup.locator("#reportBtn").click(),
  ]);
  await report.waitForLoadState();
  assert.equal(report.url(), h.extensionUrl("report.html"));
});

test("report: the last errors are shown without any address, and each channel is pre-filled", async () => {
  // A real failure first: a clip gone from the CDN when the user downloads it
  const chat = await h.openChat();
  const url = serveClip(
    h,
    "https://cdn.fbsbx.com/v/t59/audioclip-secret-123.mp4",
    3000,
    1,
    "audio/mp4"
  );
  await fetchClip(chat.page, url);
  await h.waitForItems(chat.tabId, 1);
  const popup = await h.openPopup(chat.page, 1);
  h.sites.setMode(url, "error");
  await popup.locator("#dlAllBtn").click();
  await waitFor(
    "the failure to be logged",
    () => h.errorLog(),
    (l) => l.length === 1
  );

  const report = await h.context.newPage();
  await report.goto(h.extensionUrl("report.html"));
  const diagnostics = report.locator("#diagnostics");
  await waitFor(
    "diagnostics",
    () => diagnostics.inputValue(),
    (t) => t.includes("Recent errors")
  );
  const text = await diagnostics.inputValue();
  assert.match(text, /^Extension: Audio Clip Saver \d+\.\d+\.\d+$/m);
  assert.match(text, /^Chrome: \d+/m);
  assert.match(text, /\[bulk\] #1: HTTP 500/);
  assert.doesNotMatch(text, /fbsbx|secret|audioclip/);

  await report.locator("#description").fill("The ZIP had nothing in it");
  const github = await report.locator("#githubLink").getAttribute("href");
  const q = new URL(github!).searchParams;
  assert.equal(q.get("template"), "bug_report.yml");
  assert.equal(q.get("what"), "The ZIP had nothing in it");
  assert.match(q.get("logs") ?? "", /#1: HTTP 500/);

  const form = report.locator("#formLink");
  assert.equal(await form.isVisible(), true);
  const formQuery = new URL((await form.getAttribute("href"))!).searchParams;
  assert.match(
    formQuery.get("entry.552072938") ?? "",
    /^The ZIP had nothing in it\n\n--- Diagnostics ---/
  );

  // No address configured yet: the email channel stays hidden
  assert.equal(await report.locator("#emailLink").isVisible(), false);
});

test("report: Copy puts the description and the diagnostics on the clipboard", async () => {
  await h.context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const report = await h.context.newPage();
  await report.goto(h.extensionUrl("report.html"));
  await report.locator("#description").fill("Nothing happens");
  await waitFor(
    "diagnostics",
    () => report.locator("#diagnostics").inputValue(),
    (t) => t.startsWith("Extension:")
  );
  await report.locator("#copyBtn").click();
  await report.getByText("Report copied.").waitFor();
  const copied = await report.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /^Nothing happens\n\n--- Diagnostics ---\nExtension: Audio Clip Saver/);
});
