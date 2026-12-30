// Starts Chromium with the built extension (dist/) and the fake sites, and gives the
// tests what they need: the service worker, extension pages, settings, captured clips
// and finished downloads. Run `npm run build` first (scripts/test-e2e.mjs does it).

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, type BrowserContext, type Page, type Worker } from "playwright";
import {
  CONFIG_STORAGE_KEY,
  ERROR_LOG_STORAGE_KEY,
  storageKeyForTab,
} from "../src/shared/constants";
import type { AudioItem, ExtensionConfig } from "../src/shared/types";
import { startFakeSites, type FakeSites } from "./server";

export const FIXTURE_URL = "https://www.messenger.com/fixture";
const DIST = resolve("dist");
const WAIT_MS = 10_000;

export interface FinishedDownload {
  /** Address Chrome downloaded (cut to 8 KB by chrome.downloads.search). */
  url: string;
  filename: string;
  state: string;
  error?: string;
  bytes: Uint8Array | null;
}

export interface Harness {
  context: BrowserContext;
  sites: FakeSites;
  extensionId: string;
  worker: Worker;
  extensionUrl(path: string): string;
  /** Opens the fixture chat in a new tab and waits for the extension's hook. */
  openChat(): Promise<{ page: Page; tabId: number }>;
  /**
   * Opens popup.html in a tab, then brings the chat to the front: the page follows the
   * active tab of its window, as the side panel does, and shows the chat's clips.
   */
  openPopup(chat: Page, cards: number): Promise<Page>;
  /** Saves settings as the options page would (over the defaults, never with "Save as"). */
  setConfig(patch: Partial<ExtensionConfig>): Promise<void>;
  /** Clips captured for a tab (newest first). */
  items(tabId: number): Promise<AudioItem[]>;
  /** Waits until the tab has `count` clips and returns them. */
  waitForItems(tabId: number, count: number): Promise<AudioItem[]>;
  /** Waits for `count` finished (complete or interrupted) downloads and reads them. */
  waitForDownloads(count: number): Promise<FinishedDownload[]>;
  /** Text of the toolbar badge for a tab. */
  badge(tabId: number): Promise<string>;
  /** Number of offscreen documents currently open. */
  offscreenCount(): Promise<number>;
  errorLog(): Promise<{ where: string; message: string }[]>;
  /** Forgets clips, downloads and errors, and restores the default settings. */
  reset(): Promise<void>;
  close(): Promise<void>;
}

export async function waitFor<T>(
  what: string,
  read: () => Promise<T>,
  done: (value: T) => boolean,
  timeoutMs = WAIT_MS
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last = await read();
  while (!done(last)) {
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${what}; last value: ${JSON.stringify(last)}`);
    }
    await new Promise((r) => setTimeout(r, 100));
    last = await read();
  }
  return last;
}

export async function launch(): Promise<Harness> {
  const sites = await startFakeSites();
  const profile = await mkdtemp(join(tmpdir(), "acs-e2e-"));
  // Chrome's own download handling, as for a user, into a folder of this profile
  await mkdir(join(profile, "Default"), { recursive: true });
  await writeFile(
    join(profile, "Default", "Preferences"),
    JSON.stringify({
      download: { default_directory: join(profile, "Downloads"), prompt_for_download: false },
    })
  );
  const context = await chromium.launchPersistentContext(profile, {
    // Extensions need Chromium (branded Chrome ignores --load-extension); headless is the new mode
    channel: "chromium",
    executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
    headless: process.env.E2E_HEADED !== "1",
    proxy: { server: sites.proxy, bypass: "<-loopback>" },
    args: [
      `--disable-extensions-except=${DIST}`,
      `--load-extension=${DIST}`,
      // The fake sites' throwaway certificate (server.ts); this profile is deleted after
      "--ignore-certificate-errors",
    ],
  });

  const worker =
    context.serviceWorkers().find((w) => w.url().startsWith("chrome-extension://")) ??
    (await context.waitForEvent("serviceworker", { timeout: WAIT_MS }));
  const extensionId = new URL(worker.url()).host;

  // An extension page from which chrome.* is called like the popup does
  const helper = await context.newPage();
  await helper.goto(`chrome-extension://${extensionId}/options.html`);
  // Hands downloads back to Chrome (Playwright renames them to random ids)
  const cdp = await context.newCDPSession(helper);
  await cdp.send("Browser.setDownloadBehavior", { behavior: "default" });

  async function sessionGet(key: string): Promise<unknown> {
    return worker.evaluate(async (k) => (await chrome.storage.session.get(k))[k], key);
  }

  const harness: Harness = {
    context,
    sites,
    extensionId,
    worker,
    extensionUrl: (path) => `chrome-extension://${extensionId}/${path}`,

    async openChat() {
      const page = await context.newPage();
      await page.goto(FIXTURE_URL);
      await page.waitForFunction(() => (window as { __fbasHooked?: boolean }).__fbasHooked);
      await page.bringToFront();
      const tabId = await worker.evaluate(async (url) => {
        const tabs = await chrome.tabs.query({ url: `${url}*`, active: true });
        return tabs[0]?.id ?? -1;
      }, FIXTURE_URL);
      if (tabId < 0) throw new Error("Fixture tab not found");
      return { page, tabId };
    },

    async openPopup(chat, cards) {
      const popup = await context.newPage();
      await popup.goto(harness.extensionUrl("popup.html"));
      await chat.bringToFront();
      await popup
        .locator(".item")
        .nth(cards - 1)
        .waitFor({ timeout: WAIT_MS });
      return popup;
    },

    async setConfig(patch) {
      await worker.evaluate(
        async ({ key, value }) => {
          await chrome.storage.sync.set({ [key]: value });
        },
        // No "Save as" dialog in tests: it cannot be answered headless
        { key: CONFIG_STORAGE_KEY, value: { saveAsBulk: false, ...patch } }
      );
      // The worker applies new settings from storage.onChanged: give it a turn
      await new Promise((r) => setTimeout(r, 100));
    },

    async items(tabId) {
      const raw = await sessionGet(storageKeyForTab(tabId));
      return Array.isArray(raw) ? (raw as AudioItem[]) : [];
    },

    async waitForItems(tabId, count) {
      return waitFor(
        `${String(count)} clip(s) in tab ${String(tabId)}`,
        () => harness.items(tabId),
        (list) => list.length === count
      );
    },

    async waitForDownloads(count) {
      const finished = await waitFor(
        `${String(count)} finished download(s)`,
        () =>
          helper.evaluate(async () =>
            (await chrome.downloads.search({})).filter(
              (d) => d.state === "complete" || d.state === "interrupted"
            )
          ),
        (list) => list.length >= count
      );
      return Promise.all(
        finished.map(async (d) => ({
          url: d.url,
          filename: d.filename,
          state: d.state,
          error: d.error,
          bytes: d.state === "complete" ? new Uint8Array(await readFile(d.filename)) : null,
        }))
      );
    },

    async badge(tabId) {
      return worker.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId);
    },

    async offscreenCount() {
      return worker.evaluate(
        async () =>
          (
            await chrome.runtime.getContexts({
              contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
            })
          ).length
      );
    },

    async errorLog() {
      const raw = await sessionGet(ERROR_LOG_STORAGE_KEY);
      return Array.isArray(raw) ? (raw as { where: string; message: string }[]) : [];
    },

    async reset() {
      for (const page of context.pages()) {
        if (page !== helper) await page.close();
      }
      await helper.evaluate(async () => {
        for (const d of await chrome.downloads.search({})) {
          if (d.state === "in_progress") await chrome.downloads.cancel(d.id);
          await chrome.downloads.erase({ id: d.id });
        }
      });
      // Same names in the next test must not become "name (1).m4a"
      await rm(join(profile, "Downloads"), { recursive: true, force: true });
      await worker.evaluate(async () => {
        await chrome.storage.session.clear();
        await chrome.storage.sync.clear();
      });
      await harness.setConfig({});
    },

    async close() {
      await context.close();
      await sites.close();
      await rm(profile, { recursive: true, force: true });
    },
  };

  await harness.reset();
  return harness;
}
