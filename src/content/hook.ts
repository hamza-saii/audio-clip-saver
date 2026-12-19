// Injected into the page's MAIN world at document_start.
// Captures audio AFTER decryption (Messenger E2EE): encrypted voice messages are
// never visible in plain form over the network, but end up as Blobs played by <audio>.

import {
  BRIDGE_SOURCE_TAG,
  HOOK_SOURCE_TAG,
  MAX_BLOB_SCAN_BYTES,
  MIN_AUDIO_SIZE_BYTES,
} from "../shared/constants";
import type {
  AudioCaptureVia,
  BridgeGetPostMessage,
  HookDataPostMessage,
  HookFoundPostMessage,
  PageAudioMeta,
} from "../shared/types";

interface StoredAudio {
  blob?: Blob;
  chunks?: Uint8Array[];
  mime: string;
  size?: number;
}

interface ManagedMediaSourceConstructor {
  prototype: MediaSource;
}

declare global {
  interface Window {
    __fbasHooked?: boolean;
    ManagedMediaSource?: ManagedMediaSourceConstructor;
  }
}

(() => {
  if (window.__fbasHooked) return;
  window.__fbasHooked = true;

  const origCreateObjectURL = URL.createObjectURL.bind(URL);
  const items = new Map<string, StoredAudio>();
  const seenBlobs = new WeakSet<Blob>();
  const seenBlobUrls = new Set<string>();
  let counter = 0;

  function newId(): string {
    counter += 1;
    return `${Date.now().toString(36)}-${counter}`;
  }

  function emit(meta: PageAudioMeta): void {
    const message: HookFoundPostMessage = {
      source: HOOK_SOURCE_TAG,
      type: "found",
      item: meta,
    };
    window.postMessage(message, "*");
  }

  function extFromMime(mime: string): string {
    const m = mime.toLowerCase();
    if (m.includes("mpeg")) return "mp3";
    if (m.includes("ogg") || m.includes("opus")) return "ogg";
    if (m.includes("webm")) return "webm";
    if (m.includes("wav")) return "wav";
    if (m.includes("aac")) return "aac";
    return "m4a";
  }

  function indexOfBytes(hay: Uint8Array, needle: readonly number[]): number {
    outer: for (let i = 0; i <= hay.length - needle.length; i++) {
      for (let j = 0; j < needle.length; j++) {
        if (hay[i + j] !== needle[j]) continue outer;
      }
      return i;
    }
    return -1;
  }

  const SOUN = [0x73, 0x6f, 0x75, 0x6e] as const; // "soun"
  const VIDE = [0x76, 0x69, 0x64, 0x65] as const; // "vide"

  // Determines whether a blob contains audio; returns the detected MIME type or null.
  async function sniffAudio(blob: Blob): Promise<string | null> {
    const type = (blob.type || "").toLowerCase();
    if (type.startsWith("audio/")) return type;
    if (type.startsWith("image/") || type.startsWith("text/") || type.includes("json")) {
      return null;
    }
    if (blob.size < MIN_AUDIO_SIZE_BYTES || blob.size > MAX_BLOB_SCAN_BYTES) return null;

    const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const ascii = (start: number, end: number): string =>
      String.fromCharCode(...head.slice(start, end));

    if (ascii(0, 4) === "OggS") return "audio/ogg";
    if (ascii(0, 3) === "ID3" || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) {
      return "audio/mpeg";
    }
    if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return "audio/wav";

    if (ascii(4, 8) === "ftyp") {
      const brand = ascii(8, 12);
      if (brand.startsWith("M4A") || brand.startsWith("M4B")) return "audio/mp4";
      // Generic MP4: treat as audio only if it has a "soun" track and no "vide" track
      const all = new Uint8Array(await blob.arrayBuffer());
      if (indexOfBytes(all, SOUN) !== -1 && indexOfBytes(all, VIDE) === -1) {
        return "audio/mp4";
      }
    }
    return null;
  }

  async function registerBlob(blob: Blob, via: AudioCaptureVia): Promise<void> {
    if (!(blob instanceof Blob) || seenBlobs.has(blob)) return;
    seenBlobs.add(blob);
    try {
      const mime = await sniffAudio(blob);
      if (!mime) return;
      const id = newId();
      items.set(id, { blob, mime });
      emit({ id, mime, ext: extFromMime(mime), size: blob.size, via });
    } catch {
      /* ignore */
    }
  }

  // 1) Blobs created directly in the page (decrypted voice messages)
  URL.createObjectURL = function (obj: Blob | MediaSource): string {
    const url = origCreateObjectURL(obj);
    if (obj instanceof Blob) {
      seenBlobUrls.add(url);
      void registerBlob(obj, "blob");
    }
    return url;
  };

  // 2) blob: URL assigned to a media element but created elsewhere (worker, iframe, etc.)
  function grabBlobUrl(url: string): void {
    if (!url.startsWith("blob:") || seenBlobUrls.has(url)) return;
    seenBlobUrls.add(url);
    fetch(url)
      .then((r) => r.blob())
      .then((b) => registerBlob(b, "media-src"))
      .catch(() => {});
  }

  const srcDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src");
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const origSetSrc = srcDesc?.set;
  if (origSetSrc) {
    Object.defineProperty(HTMLMediaElement.prototype, "src", {
      ...srcDesc,
      set(this: HTMLMediaElement, value: string) {
        grabBlobUrl(value);
        origSetSrc.call(this, value);
      },
    });
  }

  // eslint-disable-next-line @typescript-eslint/unbound-method
  const origSetAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (this: Element, name: string, value: string): void {
    if (this instanceof HTMLMediaElement && name.toLowerCase() === "src") {
      grabBlobUrl(value);
    }
    origSetAttr.call(this, name, value);
  };

  document.addEventListener(
    "play",
    (e: Event) => {
      const el = e.target;
      if (el instanceof HTMLMediaElement) {
        grabBlobUrl(el.currentSrc || el.src);
      }
    },
    true
  );

  // 3) Audio tracks from videos (MediaSource / DASH)
  function hookMSE(MS: { prototype: MediaSource } | undefined): void {
    if (!MS) return;
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const origAdd = MS.prototype.addSourceBuffer;

    MS.prototype.addSourceBuffer = function (this: MediaSource, mime: string): SourceBuffer {
      const sb = origAdd.call(this, mime);
      const m = mime.toLowerCase();
      if (!m.startsWith("audio/")) return sb;

      const id = newId();
      const chunks: Uint8Array[] = [];
      const rec: StoredAudio = { chunks, mime: m.split(";")[0], size: 0 };
      items.set(id, rec);
      let announced = false;
      let timer: ReturnType<typeof setTimeout> | null = null;

      // eslint-disable-next-line @typescript-eslint/unbound-method
      const origAppend = sb.appendBuffer;
      sb.appendBuffer = function (this: SourceBuffer, data: BufferSource): void {
        try {
          const view =
            data instanceof ArrayBuffer
              ? new Uint8Array(data)
              : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
          chunks.push(view.slice());
          rec.size = (rec.size ?? 0) + view.byteLength;
          timer ??= setTimeout(() => {
            timer = null;
            emit({
              id,
              mime: rec.mime,
              ext: extFromMime(rec.mime),
              size: rec.size ?? 0,
              via: "mse",
              update: announced,
            });
            announced = true;
          }, 1500);
        } catch {
          /* ignore */
        }
        origAppend.call(this, data);
      };
      return sb;
    };
  }

  hookMSE(window.MediaSource);
  hookMSE(window.ManagedMediaSource);

  // Data requests coming from the bridge (popup -> content script -> hook)
  window.addEventListener("message", (e: MessageEvent<unknown>) => {
    const msg = e.data as Partial<BridgeGetPostMessage> | null;
    if (
      e.source !== window ||
      msg?.source !== BRIDGE_SOURCE_TAG ||
      msg.type !== "get" ||
      !msg.id ||
      !msg.reqId
    ) {
      return;
    }

    const reqId = msg.reqId;
    const reply = (payload: { dataUrl?: string; error?: string }): void => {
      const response: HookDataPostMessage = {
        source: HOOK_SOURCE_TAG,
        type: "data",
        reqId,
        ...payload,
      };
      window.postMessage(response, "*");
    };

    const rec = items.get(msg.id);
    if (!rec) {
      reply({ error: "not found (page reloaded?)" });
      return;
    }

    const blobParts: BlobPart[] = rec.chunks
      ? rec.chunks.map((chunk) => new Uint8Array(chunk))
      : [];
    const blob = rec.blob ?? new Blob(blobParts, { type: rec.mime });
    const reader = new FileReader();
    reader.onload = () => {
      reply({ dataUrl: typeof reader.result === "string" ? reader.result : undefined });
    };
    reader.onerror = () => {
      reply({ error: "failed to read audio data" });
    };
    reader.readAsDataURL(blob);
  });
})();
