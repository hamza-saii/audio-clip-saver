// Manifest V3 service worker: wires the chrome.* listeners to the modules that
// capture audio (network and page), keep each tab's list, and download it.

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
import { guessExtension } from "../shared/audio-format";
import { errorMessage } from "../shared/errors";
import { timeFields } from "../shared/format";
import type {
  AudioItem,
  BulkProgressMessage,
  ExtensionConfig,
  GetDataMessage,
  GetDataResponse,
  RuntimeMessage,
} from "../shared/types";
import { isAudioResponse } from "./audio-detect";
import { createBulkRunner, runSingleDownload, type DownloadDeps } from "./bulk";
import { createErrorLog } from "./error-log";
import { getHeader, toWholeResourceUrl } from "./http";
import { saveBytesViaOffscreen } from "./offscreen-client";
import { createTabItemStore } from "./tab-items";

// --- Last errors, for the "Report a problem" page ---------------------------

const errorLog = createErrorLog(chrome.storage.session);

self.addEventListener("error", (event) => {
  void errorLog.record("worker", event.message);
});
self.addEventListener("unhandledrejection", (event) => {
  void errorLog.record("worker", errorMessage(event.reason));
});

// --- Settings ---------------------------------------------------------------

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

// --- Captured clips of each tab ---------------------------------------------

async function updateBadge(tabId: number, count: number): Promise<void> {
  try {
    await chrome.action.setBadgeText({ tabId, text: count > 0 ? String(count) : "" });
    if (count > 0) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE_COLOR });
    }
  } catch {
    // Tab may already be closed
  }
}

const tabItems = createTabItemStore(chrome.storage.session, {
  maxItems: () => currentConfig.maxItemsPerTab,
  onCountChanged: updateBadge,
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void chrome.storage.session.remove(storageKeyForTab(tabId));
});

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
    const url = toWholeResourceUrl(details.url, BYTE_RANGE_QUERY_PARAMS);
    void tabItems.add(details.tabId, {
      key: url,
      source: "net",
      url,
      ext: guessExtension(contentType, url),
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

  const { item } = msg;
  const frameId = sender.frameId ?? 0;
  void tabItems.add(sender.tab.id, {
    key: `page:${frameId}:${item.id}`,
    source: "page",
    id: item.id,
    frameId,
    via: item.via,
    ext: item.ext || DEFAULT_AUDIO_EXTENSION,
    contentType: item.mime || DEFAULT_AUDIO_MIME,
    size: item.size,
  });
});

// --- Context menu: opens the side panel -------------------------------------

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_OPEN_PANEL_ID,
      title: `Open ${PRODUCT_NAME} panel`,
      contexts: ["page", "audio", "video"],
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_OPEN_PANEL_ID || tab?.windowId === undefined) return;
  void chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
});

// --- Downloads: run here, not in the popup, which closes when it loses focus --

async function fetchItemBytes(tabId: number, item: AudioItem): Promise<Uint8Array> {
  let url: string;
  if (item.source === "page") {
    const req: GetDataMessage = { type: MSG_TYPE.GET_DATA, id: item.id };
    const res = await chrome.tabs.sendMessage<GetDataMessage, GetDataResponse | undefined>(
      tabId,
      req,
      { frameId: item.frameId }
    );
    if (!res?.dataUrl) throw new Error(res?.error ?? "no response from page");
    url = res.dataUrl;
  } else {
    url = item.url;
  }

  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

function sendProgress(tabId: number, text: string, done = false): void {
  const payload: BulkProgressMessage = { type: MSG_TYPE.BULK_PROGRESS, tabId, text, done };
  chrome.runtime.sendMessage(payload).catch(() => {});
}

function buildDownloadDeps(): DownloadDeps {
  return {
    getItems: tabItems.get,
    fetchBytes: fetchItemBytes,
    saveBytes: saveBytesViaOffscreen,
    downloadUrl: async (url, filename) => {
      // Regular http(s) URL: Chrome streams it, no size limit
      await chrome.downloads.download({ url, filename, saveAs: false });
    },
    progress: sendProgress,
    stamp: () => timeFields(new Date()).stamp,
    fetchTimeoutMs: currentConfig.fetchTimeoutMs,
    filenamePrefix: currentConfig.filenamePrefix,
    saveAsBulk: currentConfig.saveAsBulk,
    markDownloaded: tabItems.markDownloaded,
    onError: (where, message) => {
      void errorLog.record(where, message);
    },
  };
}

// Created once: it refuses a second bulk download while one is running
const startBulk = createBulkRunner(buildDownloadDeps);

chrome.runtime.onMessage.addListener((msg: RuntimeMessage | undefined, _sender, sendResponse) => {
  if (msg?.type === MSG_TYPE.BULK_DOWNLOAD) {
    void configReady.then(() => startBulk(msg.tabId, msg.targets));
    return;
  }
  if (msg?.type === MSG_TYPE.DOWNLOAD_ONE) {
    void configReady
      .then(() => runSingleDownload(msg.tabId, msg.target, buildDownloadDeps()))
      .then(sendResponse);
    return true; // async response
  }
});
