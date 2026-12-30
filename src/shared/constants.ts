// Shared protocol tags, defaults, message types, and limits.

export const PRODUCT_NAME = "Audio Clip Saver";

export const MAX_ITEMS_PER_TAB = 30;
export const MIN_AUDIO_SIZE_BYTES = 1024;
export const MAX_BLOB_SCAN_BYTES = 40 * 1024 * 1024;
export const FETCH_TIMEOUT_MS = 30_000;

// Neutral teal accent (replaces legacy social-network blue)
export const BADGE_COLOR = "#0d9488";

export const DEFAULT_AUDIO_EXTENSION = "m4a";
export const DEFAULT_AUDIO_MIME = "audio/mp4";
export const ZIP_MIME = "application/zip";
export const DEFAULT_FILENAME_PREFIX = "audio-clip";

// Substrings of the URLs of Messenger voice clips, whatever MIME type they are served with
export const VOICE_CLIP_URL_HINTS = ["audioclip", "audio_clip"] as const;

// Query parameters of a DASH segment request: together they select a byte range of the file
export const BYTE_RANGE_QUERY_PARAMS = ["bytestart", "byteend"] as const;

// window.postMessage types between hook.ts (page) and bridge.ts (content script)
export const POST_MSG_TYPE = {
  FOUND: "found",
  DATA: "data",
  GET: "get",
} as const;
// MSE audio arrives in segments: announced once no segment came for this long
export const MSE_ANNOUNCE_DELAY_MS = 1500;

export const HOOK_SOURCE_TAG = "fbas-hook";
export const BRIDGE_SOURCE_TAG = "fbas-bridge";
export const OFFSCREEN_TARGET = "offscreen";

export const OFFSCREEN_PATH = "offscreen.html";
export const WHATS_NEW_PATH = "whats-new.html";
export const REPORT_PATH = "report.html";
export const CONTEXT_MENU_OPEN_PANEL_ID = "acs-open-side-panel";
// Must be a positive multiple of 3 so base64 chunks have no internal "=" padding.
export const OFFSCREEN_CHUNK_BYTES = 3 * 1024 * 1024;

export const CONFIG_STORAGE_KEY = "config";
export const TAB_STORAGE_PREFIX = "tab_";
// In chrome.storage.session: the last errors, for the "Report a problem" page
export const ERROR_LOG_STORAGE_KEY = "errorLog";

export function storageKeyForTab(tabId: number): string {
  return `${TAB_STORAGE_PREFIX}${tabId}`;
}

export const MSG_TYPE = {
  PAGE_AUDIO: "pageAudio",
  GET_DATA: "getData",
  BULK_DOWNLOAD: "bulkDownload",
  DOWNLOAD_ONE: "downloadOne",
  BULK_PROGRESS: "bulkProgress",
} as const;

export const OFFSCREEN_MSG_TYPE = {
  CHUNK: "chunk",
  FINISH: "finish",
  REVOKE: "revoke",
} as const;

export const DEFAULT_ALLOWED_HOSTS: readonly string[] = [
  "*://*.facebook.com/*",
  "*://*.messenger.com/*",
  "*://*.fbcdn.net/*",
  "*://*.fbsbx.com/*",
];

export const DEFAULT_EXCLUDED_URL_PATTERNS: readonly string[] = [
  "static.xx.fbcdn.net/rsrc.php",
  "/sound/",
];

// Keep in sync with host_permissions in public/manifest.json
export const MONITORED_URL_PATTERNS: string[] = [...DEFAULT_ALLOWED_HOSTS];
