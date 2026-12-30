// Validation of the window.postMessage traffic from hook.ts (MAIN world) to bridge.ts.
// Kept free of chrome.* so it can be unit-tested.
//
// Any script of the page can post the same messages as hook.ts: everything received
// is untrusted. Fields are checked before being used, and `ext` ends up in file and
// ZIP entry names, so it must never carry a path ("../").

import { HOOK_SOURCE_TAG, POST_MSG_TYPE } from "../shared/constants";
import type { AudioCaptureVia, GetDataResponse, PageAudioMeta } from "../shared/types";

export type ParsedHookMessage =
  | { kind: "found"; item: PageAudioMeta }
  | { kind: "data"; reqId: string; response: GetDataResponse };

const VIAS: ReadonlySet<string> = new Set<AudioCaptureVia>(["blob", "media-src", "mse"]);
const SAFE_EXT = /^[a-z0-9]{1,10}$/i;
const MAX_ID_LENGTH = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function nonEmptyString(value: unknown, maxLength = MAX_ID_LENGTH): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength;
}

function parseItem(raw: unknown): PageAudioMeta | null {
  if (!isRecord(raw)) return null;
  const { id, mime, ext, size, via, update } = raw;
  if (!nonEmptyString(id)) return null;
  if (typeof via !== "string" || !VIAS.has(via)) return null;
  return {
    id,
    via: via as AudioCaptureVia,
    mime: typeof mime === "string" && mime.length <= MAX_ID_LENGTH ? mime : "",
    // Unsafe extension: dropped, the service worker falls back to the default one
    ext: typeof ext === "string" && SAFE_EXT.test(ext) ? ext.toLowerCase() : "",
    size: typeof size === "number" && Number.isFinite(size) && size >= 0 ? Math.floor(size) : 0,
    ...(update === true ? { update: true } : {}),
  };
}

/** Returns the validated message, or null for anything that is not a well-formed hook message. */
export function parseHookMessage(data: unknown): ParsedHookMessage | null {
  if (!isRecord(data) || data.source !== HOOK_SOURCE_TAG) return null;

  if (data.type === POST_MSG_TYPE.FOUND) {
    const item = parseItem(data.item);
    return item ? { kind: "found", item } : null;
  }

  if (data.type === POST_MSG_TYPE.DATA) {
    if (!nonEmptyString(data.reqId)) return null;
    if (typeof data.error === "string" && data.error) {
      return { kind: "data", reqId: data.reqId, response: { error: data.error } };
    }
    if (typeof data.dataUrl === "string" && data.dataUrl.startsWith("data:")) {
      return { kind: "data", reqId: data.reqId, response: { dataUrl: data.dataUrl } };
    }
    return { kind: "data", reqId: data.reqId, response: { error: "invalid response" } };
  }

  return null;
}
