// Manifest V3 service worker: monitors audio requests on the active tab
// and orchestrates bulk export into a single ZIP archive via the offscreen document.

import { DEFAULT_CONFIG, loadConfig, matchesAllowedHosts, sanitizeConfig } from "../shared/config";
import {
  BADGE_COLOR,
  BYTE_RANGE_QUERY_PARAMS,
  CONFIG_STORAGE_KEY,
  CONTEXT_MENU_OPEN_PANEL_ID,
  DEFAULT_AUDIO_EXTENSION,
  DEFAULT_AUDIO_MIME,
  MONITORED_URL_PATTERNS,
  MSG_TYPE,
  PRODUCT_NAME,
  storageKeyForTab,
} from "../shared/constants";
import type {
  AudioItem,
  BulkProgressMessage,
  ExtensionConfig,
  GetDataMessage,
  GetDataResponse,
  NewAudioItem,
  RuntimeMessage,
  TimeFields,
} from "../shared/types";
import { isAudioResponse } from "./audio-detect";
import { guessExtension } from "../shared/audio-format";
import { getHeader, toWholeResourceUrl } from "./http";
import { createBulkRunner, runSingleDownload, type DownloadDeps } from "./bulk";
import { saveBytesViaOffscreen } from "./offscreen-client";

let currentConfig: ExtensionConfig = { ...DEFAULT_CONFIG };
const configReady = loadConfig()
  .then((cfg) => {
    currentConfig = cfg;
  })
  .catch(() => {});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync" || !(CONFIG_STORAGE_KEY in changes)) return;
  currentConfig = sanitizeConfig(changes[CONFIG_STORAGE_KEY].newValue);
});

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
      if (list.length > currentConfig.maxItemsPerTab) {
        list.length = currentConfig.maxItemsPerTab;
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
    if (!currentConfig.captureNetwork) return;
    if (!matchesAllowedHosts(details.url, currentConfig.allowedHosts)) return;

    const contentType = getHeader(details.responseHeaders, "content-type");
    if (!isAudioResponse(details.url, contentType, currentConfig.excludedUrlPatterns)) return;

    const contentLength = parseInt(getHeader(details.responseHeaders, "content-length"), 10) || 0;
    // Ignore tiny probes smaller than the configured minimum size
    if (contentLength > 0 && contentLength < currentConfig.minAudioSizeBytes) return;

    // One entry per clip: every DASH segment maps to the whole file, which is what gets downloaded
    const cleanUrl = toWholeResourceUrl(details.url, BYTE_RANGE_QUERY_PARAMS);
    void addItem(details.tabId, {
      key: cleanUrl,
      source: "net",
      url: cleanUrl,
      ext: guessExtension(contentType, cleanUrl),
      contentType: contentType || DEFAULT_AUDIO_MIME,
      size: contentLength,
    });
  },
  { urls: MONITORED_URL_PATTERNS },
  ["responseHeaders"]
);

// Source 2: audio captured in-page after decryption (hook.ts -> bridge.ts)
chrome.runtime.onMessage.addListener((msg: RuntimeMessage | undefined, sender) => {
  if (msg?.type !== MSG_TYPE.PAGE_AUDIO || sender.tab?.id === undefined) return;
  if (!currentConfig.capturePage) return;
  if (sender.tab.url && !matchesAllowedHosts(sender.tab.url, currentConfig.allowedHosts)) return;

  const it = msg.item;
  const frameId = sender.frameId ?? 0;

  void addItem(sender.tab.id, {
    key: `page:${frameId}:${it.id}`,
    source: "page",
    id: it.id,
    frameId,
    via: it.via,
    ext: it.ext || DEFAULT_AUDIO_EXTENSION,
    contentType: it.mime || DEFAULT_AUDIO_MIME,
    size: it.size || 0,
  });
});

function markItemsDownloaded(tabId: number, keys: string[]): Promise<void> {
  if (keys.length === 0) return Promise.resolve();
  const keySet = new Set(keys);
  return enqueue(async () => {
    const storageKey = storageKeyForTab(tabId);
    const list = await getTabItems(tabId);
    let changed = false;
    for (const item of list) {
      if (keySet.has(item.key) && !item.downloaded) {
        item.downloaded = true;
        changed = true;
      }
    }
    if (changed) {
      await chrome.storage.session.set({ [storageKey]: list });
    }
  });
}

function registerContextMenu(): void {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_OPEN_PANEL_ID,
      title: `Open ${PRODUCT_NAME} panel`,
      contexts: ["page", "audio", "video"],
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  registerContextMenu();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_OPEN_PANEL_ID || tab?.windowId === undefined) return;
  void chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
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
    const req: GetDataMessage = { type: MSG_TYPE.GET_DATA, id: item.id };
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
  const payload: BulkProgressMessage = { type: MSG_TYPE.BULK_PROGRESS, tabId, text, done };
  chrome.runtime.sendMessage(payload).catch(() => {});
}

function buildDownloadDeps(): DownloadDeps {
  return {
    getItems: getTabItems,
    fetchBytes: fetchItemBytes,
    saveBytes: saveBytesViaOffscreen,
    downloadUrl: async (url, filename) => {
      // Regular http(s) URL: Chrome streams it, no size limit
      await chrome.downloads.download({ url, filename, saveAs: false });
    },
    progress: sendProgress,
    stamp: () => timeFields().stamp,
    fetchTimeoutMs: currentConfig.fetchTimeoutMs,
    filenamePrefix: currentConfig.filenamePrefix,
    saveAsBulk: currentConfig.saveAsBulk,
    markDownloaded: markItemsDownloaded,
  };
}

let bulkRunning = false;

chrome.runtime.onMessage.addListener((msg: RuntimeMessage | undefined, _sender, sendResponse) => {
  if (msg?.type === MSG_TYPE.BULK_DOWNLOAD) {
    void configReady.then(async () => {
      if (bulkRunning) {
        sendProgress(msg.tabId, "A bulk download is already running, please wait.", true);
        return;
      }
      bulkRunning = true;
      try {
        const startBulk = createBulkRunner(buildDownloadDeps());
        await startBulk(msg.tabId, msg.targets);
      } finally {
        bulkRunning = false;
      }
    });
    return;
  }
  if (msg?.type === MSG_TYPE.DOWNLOAD_ONE) {
    void configReady
      .then(() => runSingleDownload(msg.tabId, msg.target, buildDownloadDeps()))
      .then(sendResponse);
    return true; // async response
  }
});
