// Saves bytes through the offscreen document.
//
// WHY: chrome.downloads.download() with a data: URL fails above ~2 MB (Chrome
// URL length limit) and produces an empty 0-byte file. A service worker has no
// URL.createObjectURL, so we delegate blob: URL creation to an offscreen document.

import { toBase64Chunks } from "../shared/base64";
import {
  OFFSCREEN_CHUNK_BYTES,
  OFFSCREEN_MSG_TYPE,
  OFFSCREEN_PATH,
  OFFSCREEN_TARGET,
  ZIP_MIME,
} from "../shared/constants";
import type { OffscreenMessage, OffscreenResponse } from "../shared/types";

let creating: Promise<void> | null = null;
// Number of saves using the offscreen document: it is closed only when the last one ends,
// otherwise closing it would invalidate the blob: URL of a download still in progress.
let activeJobs = 0;

async function ensureOffscreenDocument(): Promise<void> {
  const url = chrome.runtime.getURL(OFFSCREEN_PATH);
  // chrome.runtime.getContexts needs Chrome 116 (minimum_chrome_version in the manifest)
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [url],
  });
  if (contexts.length > 0) return;

  creating ??= chrome.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      reasons: [chrome.offscreen.Reason.BLOBS],
      justification: "Create a blob: URL to download captured audio",
    })
    .finally(() => {
      creating = null;
    });
  await creating;
}

async function sendToOffscreen(msg: OffscreenMessage): Promise<OffscreenResponse> {
  const res = await chrome.runtime.sendMessage<OffscreenMessage, OffscreenResponse | undefined>(
    msg
  );
  if (!res) return { ok: false, error: "no response from offscreen document" };
  return res;
}

/**
 * Resolves when the download completes; rejects when it is interrupted
 * (cancelled "Save as" dialog, disk full, ...), so the caller never reports
 * a success for a file that does not exist.
 */
function waitForDownloadEnd(downloadId: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (state: string | undefined, error: string | undefined) => {
      if (settled || (state !== "complete" && state !== "interrupted")) return;
      settled = true;
      chrome.downloads.onChanged.removeListener(listener);
      if (state === "complete") resolve();
      else if (error === "USER_CANCELED") reject(new Error("download cancelled"));
      else reject(new Error(`download failed (${error ?? "unknown error"})`));
    };
    const listener = (delta: chrome.downloads.DownloadDelta) => {
      if (delta.id === downloadId) finish(delta.state?.current, delta.error?.current);
    };
    chrome.downloads.onChanged.addListener(listener);
    // The download may have already ended before the listener was attached
    void chrome.downloads.search({ id: downloadId }).then((results) => {
      const item = results.at(0);
      if (!item) finish("interrupted", "download not found");
      else finish(item.state, item.error);
    });
  });
}

export async function saveBytesViaOffscreen(
  bytes: Uint8Array,
  filename: string,
  mime: string,
  saveAs: boolean
): Promise<void> {
  activeJobs++;
  let url: string | undefined;
  try {
    await ensureOffscreenDocument();

    const jobId = crypto.randomUUID();
    const chunks = toBase64Chunks(bytes, OFFSCREEN_CHUNK_BYTES);
    for (let index = 0; index < chunks.length; index++) {
      const res = await sendToOffscreen({
        target: OFFSCREEN_TARGET,
        type: OFFSCREEN_MSG_TYPE.ZIP_CHUNK,
        jobId,
        index,
        chunk: chunks[index],
      });
      if (!res.ok) throw new Error(res.error);
    }

    const finish = await sendToOffscreen({
      target: OFFSCREEN_TARGET,
      type: OFFSCREEN_MSG_TYPE.ZIP_FINISH,
      jobId,
      mime,
    });
    if (!finish.ok) throw new Error(finish.error);
    if (!finish.url) throw new Error("offscreen document did not return a URL");
    url = finish.url;

    const downloadId = await chrome.downloads.download({ url, filename, saveAs });
    // Keep the blob: URL alive until Chrome finishes writing the file
    await waitForDownloadEnd(downloadId);
  } finally {
    activeJobs--;
    if (url) {
      const revoked = url;
      await sendToOffscreen({
        target: OFFSCREEN_TARGET,
        type: OFFSCREEN_MSG_TYPE.REVOKE,
        url: revoked,
      }).catch(() => undefined);
    }
    // Closing the document also frees chunks of a job that failed halfway
    if (activeJobs === 0) await chrome.offscreen.closeDocument().catch(() => undefined);
  }
}

export function saveZipViaOffscreen(zip: Uint8Array, filename: string): Promise<void> {
  return saveBytesViaOffscreen(zip, filename, ZIP_MIME, true);
}
