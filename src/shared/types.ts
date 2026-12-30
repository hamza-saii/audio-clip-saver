import type {
  BRIDGE_SOURCE_TAG,
  HOOK_SOURCE_TAG,
  MSG_TYPE,
  OFFSCREEN_MSG_TYPE,
  OFFSCREEN_TARGET,
  POST_MSG_TYPE,
} from "./constants";

export type AudioCaptureVia = "blob" | "media-src" | "mse";

export type ThemeMode = "system" | "dark" | "light";

export interface ExtensionConfig {
  /** URL match patterns allowed for audio capture (subset of manifest host_permissions). */
  allowedHosts: string[];
  /** Substrings that exclude tiny UI sound effects or unwanted URLs. */
  excludedUrlPatterns: string[];
  /** Capture unencrypted audio via webRequest. */
  captureNetwork: boolean;
  /** Capture decrypted in-page audio (Blob / MediaSource). */
  capturePage: boolean;
  /** Maximum number of captured audio entries retained per tab. */
  maxItemsPerTab: number;
  /** Ignore network audio responses smaller than this size (bytes). */
  minAudioSizeBytes: number;
  /** Per-audio fetch timeout in milliseconds. */
  fetchTimeoutMs: number;
  /** Prefix used for saved audio files and ZIP archives. */
  filenamePrefix: string;
  /** Show the "Save as" dialog for bulk ZIP downloads. */
  saveAsBulk: boolean;
  /** Visual theme for the popup and options pages. */
  theme: ThemeMode;
}

export interface PageAudioMeta {
  id: string;
  mime: string;
  ext: string;
  size: number;
  via: AudioCaptureVia;
  update?: boolean;
}

interface BaseAudioItem {
  key: string;
  ext: string;
  contentType: string;
  size: number;
  time: string;
  stamp: string;
  downloaded?: boolean;
}

export interface NetAudioItem extends BaseAudioItem {
  source: "net";
  url: string;
}

export interface PageAudioItem extends BaseAudioItem {
  source: "page";
  id: string;
  frameId: number;
  via: AudioCaptureVia;
}

export type AudioItem = NetAudioItem | PageAudioItem;

export type NewAudioItem =
  Omit<NetAudioItem, "time" | "stamp"> | Omit<PageAudioItem, "time" | "stamp">;

export interface TimeFields {
  time: string;
  stamp: string;
}

export type GetDataResponse =
  { dataUrl: string; error?: undefined } | { error: string; dataUrl?: undefined };

// Messages exchanged via chrome.runtime / chrome.tabs
export interface PageAudioMessage {
  type: typeof MSG_TYPE.PAGE_AUDIO;
  item: PageAudioMeta;
}

export interface GetDataMessage {
  type: typeof MSG_TYPE.GET_DATA;
  id: string;
}

/** An audio selected in the popup: its storage key and the number shown to the user (#n). */
export interface DownloadTarget {
  key: string;
  n: number;
}

export interface BulkDownloadMessage {
  type: typeof MSG_TYPE.BULK_DOWNLOAD;
  tabId: number;
  targets: DownloadTarget[];
}

export interface DownloadOneMessage {
  type: typeof MSG_TYPE.DOWNLOAD_ONE;
  tabId: number;
  target: DownloadTarget;
}

export type DownloadOneResponse = { ok: true } | { ok: false; error: string };

export interface BulkProgressMessage {
  type: typeof MSG_TYPE.BULK_PROGRESS;
  tabId: number;
  text: string;
  done: boolean;
}

export type RuntimeMessage =
  | PageAudioMessage
  | GetDataMessage
  | BulkDownloadMessage
  | DownloadOneMessage
  | BulkProgressMessage;

// Messages exchanged between the service worker and the offscreen document
export type OffscreenMessage =
  | {
      target: typeof OFFSCREEN_TARGET;
      type: typeof OFFSCREEN_MSG_TYPE.ZIP_CHUNK;
      jobId: string;
      index: number;
      chunk: string;
    }
  | {
      target: typeof OFFSCREEN_TARGET;
      type: typeof OFFSCREEN_MSG_TYPE.ZIP_FINISH;
      jobId: string;
      mime: string;
    }
  | {
      target: typeof OFFSCREEN_TARGET;
      type: typeof OFFSCREEN_MSG_TYPE.REVOKE;
      url: string;
    };

export type OffscreenResponse = { ok: true; url?: string } | { ok: false; error: string };

// Messages exchanged via window.postMessage between hook.ts and bridge.ts
export interface HookFoundPostMessage {
  source: typeof HOOK_SOURCE_TAG;
  type: typeof POST_MSG_TYPE.FOUND;
  item: PageAudioMeta;
}

export interface HookDataPostMessage {
  source: typeof HOOK_SOURCE_TAG;
  type: typeof POST_MSG_TYPE.DATA;
  reqId: string;
  dataUrl?: string;
  error?: string;
}

export interface BridgeGetPostMessage {
  source: typeof BRIDGE_SOURCE_TAG;
  type: typeof POST_MSG_TYPE.GET;
  id: string;
  reqId: string;
}

export type HookPostMessage = HookFoundPostMessage | HookDataPostMessage;
