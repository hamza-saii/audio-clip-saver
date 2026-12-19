export const MAX_ITEMS_PER_TAB = 30;
export const MIN_AUDIO_SIZE_BYTES = 1024;
export const MAX_BLOB_SCAN_BYTES = 40 * 1024 * 1024;
export const BADGE_COLOR = "#1877F2";

export const HOOK_SOURCE_TAG = "fbas-hook";
export const BRIDGE_SOURCE_TAG = "fbas-bridge";

export const OFFSCREEN_PATH = "offscreen.html";
// Must be a positive multiple of 3 so base64 chunks have no internal "=" padding.
export const OFFSCREEN_CHUNK_BYTES = 3 * 1024 * 1024;

export const MONITORED_URL_PATTERNS: string[] = [
  "*://*.facebook.com/*",
  "*://*.messenger.com/*",
  "*://*.fbcdn.net/*",
  "*://*.fbsbx.com/*",
];

export function storageKeyForTab(tabId: number): string {
  return `tab_${tabId}`;
}

// Maximum time to fetch one audio before it is counted as failed, so that a
// frame that never answers cannot stall a whole bulk download.
export const FETCH_TIMEOUT_MS = 30_000;
