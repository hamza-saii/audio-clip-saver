// Manifest V3 service worker: monitors audio requests on the active tab
// and orchestrates bulk export into a single ZIP archive via the offscreen document.

import {
  BADGE_COLOR,
  MAX_ITEMS_PER_TAB,
  MIN_AUDIO_SIZE_BYTES,
  MONITORED_URL_PATTERNS,
  storageKeyForTab,
} from "../shared/constants";
import type {
  AudioItem,
  BulkProgressMessage,
  GetDataMessage,
  GetDataResponse,
  NewAudioItem,
  RuntimeMessage,
  TimeFields,
} from "../shared/types";
import { getHeader, guessExtension, isAudioResponse, normalizeUrl } from "./audio-detect";
import { createBulkRunner, runSingleDownload, type DownloadDeps } from "./bulk";
import { saveBytesViaOffscreen } from "./offscreen-client";

async function updateBadge(tabId: number, count: number): Promise<void> {
  try {
    await chrome.action.setBadgeText({
      tabId,
      text: count > 0 ? String(count) : "",
    });
    if (count > 0) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE_COLOR });
    }
  } catch {
    // Tab may already be closed
  }
}

// Serialization queue to prevent concurrent writes from overwriting session storage
let queue: Promise<void> = Promise.resolve();
function enqueue(fn: () => Promise<void>): Promise<void> {
  queue = queue.then(fn).catch(() => {});
  return queue;
}

function timeFields(): TimeFields {
  const now = new Date();
  return {
    time: now.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
    stamp: now.toISOString().replace(/[-:T]/g, "").slice(0, 14),
  };
}

async function getTabItems(tabId: number): Promise<AudioItem[]> {
  const storageKey = storageKeyForTab(tabId);
  const data = await chrome.storage.session.get(storageKey);
  const raw: unknown = data[storageKey];
  return Array.isArray(raw) ? (raw as AudioItem[]) : [];
}

// item.key deduplicates entries; if an item already exists, only update its size
function addItem(tabId: number, item: NewAudioItem): Promise<void> {
  return enqueue(async () => {
    const storageKey = storageKeyForTab(tabId);
    const list = await getTabItems(tabId);

    const existing = list.find((it) => it.key === item.key);
    if (existing) {
      if (item.size) existing.size = item.size;
    } else {
      const entry: AudioItem = { ...item, ...timeFields() };
      list.unshift(entry);
      if (list.length > MAX_ITEMS_PER_TAB) {
        list.length = MAX_ITEMS_PER_TAB;
      }
    }

    await chrome.storage.session.set({ [storageKey]: list });
    await updateBadge(tabId, list.length);
  });
}

// Source 1: network requests (unencrypted audio: videos, legacy voice notes, etc.)
chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (details.tabId < 0) return;
    if (details.statusCode < 200 || details.statusCode >= 300) return;

    const contentType = getHeader(details.responseHeaders, "content-type");
    if (!isAudioResponse(details.url, contentType)) return;

    const contentLength = parseInt(getHeader(details.responseHeaders, "content-length"), 10) || 0;
    // Ignore tiny probes smaller than 1 KB
    if (contentLength > 0 && contentLength < MIN_AUDIO_SIZE_BYTES) return;

    const cleanUrl = normalizeUrl(details.url);
    void addItem(details.tabId, {
      key: cleanUrl,
      source: "net",
      url: cleanUrl,
      ext: guessExtension(cleanUrl, contentType),
      contentType: contentType || "audio/mp4",
      size: contentLength,
    });
  },
  { urls: MONITORED_URL_PATTERNS },
  ["responseHeaders"]
);

// Source 2: audio captured in-page after decryption (hook.ts -> bridge.ts)
chrome.runtime.onMessage.addListener((msg: RuntimeMessage | undefined, sender) => {
  if (msg?.type !== "pageAudio" || sender.tab?.id === undefined) return;
  const it = msg.item;
  const frameId = sender.frameId ?? 0;

  void addItem(sender.tab.id, {
    key: `page:${frameId}:${it.id}`,
    source: "page",
    id: it.id,
    frameId,
    via: it.via,
    ext: it.ext || "m4a",
    contentType: it.mime || "audio/mp4",
    size: it.size || 0,
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void chrome.storage.session.remove(storageKeyForTab(tabId));
});

// ---------------------------------------------------------------------------
// Bulk download: pack everything into a single .zip archive via the offscreen
// document (one "Save as" dialog, and continues running even if the popup closes)

async function fetchItemBytes(tabId: number, item: AudioItem): Promise<Uint8Array> {
  let url: string;
  if (item.source === "page") {
    const req: GetDataMessage = { type: "getData", id: item.id };
    const res = await chrome.tabs.sendMessage<GetDataMessage, GetDataResponse | undefined>(
      tabId,
      req,
      { frameId: item.frameId }
    );

    if (!res || res.error || !res.dataUrl) {
      throw new Error(res?.error ?? "no response from page");
    }
    url = res.dataUrl;
  } else {
    url = item.url;
  }

  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

function sendProgress(tabId: number, text: string, done = false): void {
  const payload: BulkProgressMessage = { type: "bulkProgress", tabId, text, done };
  chrome.runtime.sendMessage(payload).catch(() => {});
}

const downloadDeps: DownloadDeps = {
  getItems: getTabItems,
  fetchBytes: fetchItemBytes,
  saveBytes: saveBytesViaOffscreen,
  downloadUrl: async (url, filename) => {
    // Regular http(s) URL: Chrome streams it, no size limit
    await chrome.downloads.download({ url, filename, saveAs: false });
  },
  progress: sendProgress,
  stamp: () => timeFields().stamp,
};

const startBulk = createBulkRunner(downloadDeps);

chrome.runtime.onMessage.addListener((msg: RuntimeMessage | undefined, _sender, sendResponse) => {
  if (msg?.type === "bulkDownload") {
    void startBulk(msg.tabId, msg.targets);
    return;
  }
  if (msg?.type === "downloadOne") {
    void runSingleDownload(msg.tabId, msg.target, downloadDeps).then(sendResponse);
    return true; // async response
  }
});
