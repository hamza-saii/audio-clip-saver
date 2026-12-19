export type AudioCaptureVia = "blob" | "media-src" | "mse";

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
  type: "pageAudio";
  item: PageAudioMeta;
}

export interface GetDataMessage {
  type: "getData";
  id: string;
}

/** An audio selected in the popup: its storage key and the number shown to the user (#n). */
export interface DownloadTarget {
  key: string;
  n: number;
}

export interface BulkDownloadMessage {
  type: "bulkDownload";
  tabId: number;
  targets: DownloadTarget[];
}

export interface DownloadOneMessage {
  type: "downloadOne";
  tabId: number;
  target: DownloadTarget;
}

export type DownloadOneResponse = { ok: true } | { ok: false; error: string };

export interface BulkProgressMessage {
  type: "bulkProgress";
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
      target: "offscreen";
      type: "zipChunk";
      jobId: string;
      index: number;
      chunk: string;
    }
  | {
      target: "offscreen";
      type: "zipFinish";
      jobId: string;
      mime: string;
    }
  | {
      target: "offscreen";
      type: "revoke";
      url: string;
    };

export type OffscreenResponse = { ok: true; url?: string } | { ok: false; error: string };

// Messages exchanged via window.postMessage between hook.ts and bridge.ts
export interface HookFoundPostMessage {
  source: "fbas-hook";
  type: "found";
  item: PageAudioMeta;
}

export interface HookDataPostMessage {
  source: "fbas-hook";
  type: "data";
  reqId: string;
  dataUrl?: string;
  error?: string;
}

export interface BridgeGetPostMessage {
  source: "fbas-bridge";
  type: "get";
  id: string;
  reqId: string;
}

export type HookPostMessage = HookFoundPostMessage | HookDataPostMessage;
