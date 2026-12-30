// Injected into the page's MAIN world at document_start.
// Captures audio AFTER decryption (Messenger E2EE): encrypted voice messages are
// never visible in plain form over the network, but end up as Blobs played by <audio>.

import {
  BRIDGE_SOURCE_TAG,
  HOOK_SOURCE_TAG,
  MSE_ANNOUNCE_DELAY_MS,
  POST_MSG_TYPE,
} from "../shared/constants";
import { guessExtension, isAudioMime, mimeEssence } from "../shared/audio-format";
import { sniffAudioMime } from "../shared/audio-sniff";
import type {
  AudioCaptureVia,
  BridgeGetPostMessage,
  HookDataPostMessage,
  HookFoundPostMessage,
  PageAudioMeta,
} from "../shared/types";

/** A captured audio: a whole Blob, or the segments of an MSE audio track. */
type StoredAudio =
  | { kind: "blob"; blob: Blob; mime: string }
  | { kind: "mse"; chunks: Uint8Array<ArrayBuffer>[]; mime: string; size: number };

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
      type: POST_MSG_TYPE.FOUND,
      item: meta,
    };
    window.postMessage(message, "*");
  }

  async function registerBlob(blob: Blob, via: AudioCaptureVia): Promise<void> {
    if (!(blob instanceof Blob) || seenBlobs.has(blob)) return;
    seenBlobs.add(blob);
    try {
      const mime = await sniffAudioMime(blob);
      if (!mime) return;
      const id = newId();
      items.set(id, { kind: "blob", blob, mime });
      emit({ id, mime, ext: guessExtension(mime), size: blob.size, via });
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
      if (!isAudioMime(mime)) return sb;

      const id = newId();
      const rec: StoredAudio = { kind: "mse", chunks: [], mime: mimeEssence(mime), size: 0 };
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
          // Copied: the page may reuse its buffer after appendBuffer returns
          rec.chunks.push(view.slice());
          rec.size += view.byteLength;
          timer ??= setTimeout(() => {
            timer = null;
            emit({
              id,
              mime: rec.mime,
              ext: guessExtension(rec.mime),
              size: rec.size,
              via: "mse",
              update: announced,
            });
            announced = true;
          }, MSE_ANNOUNCE_DELAY_MS);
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
      msg.type !== POST_MSG_TYPE.GET ||
      !msg.id ||
      !msg.reqId
    ) {
      return;
    }

    const reqId = msg.reqId;
    const reply = (payload: { dataUrl?: string; error?: string }): void => {
      const response: HookDataPostMessage = {
        source: HOOK_SOURCE_TAG,
        type: POST_MSG_TYPE.DATA,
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

    // MSE segments are joined only when asked for, without copying them again
    const blob = rec.kind === "blob" ? rec.blob : new Blob(rec.chunks, { type: rec.mime });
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
