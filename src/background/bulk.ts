// Download orchestration (bulk ZIP and single file) without a direct `chrome`
// dependency: everything is injected so the flows are unit-testable.

import { DEFAULT_FILENAME_PREFIX, FETCH_TIMEOUT_MS, ZIP_MIME } from "../shared/constants";
import type { AudioItem, DownloadOneResponse, DownloadTarget } from "../shared/types";
import { errorMessage } from "../shared/errors";
import { buildZip, type ZipEntry } from "./zip";

export interface DownloadDeps {
  getItems(tabId: number): Promise<AudioItem[]>;
  fetchBytes(tabId: number, item: AudioItem): Promise<Uint8Array>;
  /** Saves bytes through a blob: URL (never a data: URL, see AGENTS.md). */
  saveBytes(bytes: Uint8Array, filename: string, mime: string, saveAs: boolean): Promise<void>;
  /** Downloads a regular http(s) URL directly. */
  downloadUrl(url: string, filename: string): Promise<void>;
  progress(tabId: number, text: string, done?: boolean): void;
  stamp(): string;
  /** Per-audio fetch timeout; defaults to FETCH_TIMEOUT_MS. */
  fetchTimeoutMs?: number;
  /** Optional filename prefix; defaults to DEFAULT_FILENAME_PREFIX. */
  filenamePrefix?: string;
  /** Optional bulk saveAs toggle; defaults to true. */
  saveAsBulk?: boolean;
  /** Optional hook invoked after items are successfully saved. */
  markDownloaded?: (tabId: number, keys: string[]) => Promise<void>;
  /** Optional hook told about each failure with its reason (for problem reports). */
  onError?: (where: "bulk" | "download", message: string) => void;
}

const NOT_IN_LIST = "this audio is no longer in the list";

export interface BulkResult {
  saved: number;
  failed: string[];
}

export function entryName(
  item: AudioItem,
  n: number,
  prefix: string = DEFAULT_FILENAME_PREFIX
): string {
  return `${prefix}-${item.stamp}-${n}.${item.ext}`;
}

export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label}: timed out after ${ms} ms`));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    clearTimeout(timer);
  });
}

function fetchWithTimeout(tabId: number, item: AudioItem, deps: DownloadDeps): Promise<Uint8Array> {
  return withTimeout(
    deps.fetchBytes(tabId, item),
    deps.fetchTimeoutMs ?? FETCH_TIMEOUT_MS,
    "fetching audio"
  );
}

export async function runBulkDownload(
  tabId: number,
  targets: DownloadTarget[],
  deps: DownloadDeps
): Promise<BulkResult> {
  const prefix = deps.filenamePrefix ?? DEFAULT_FILENAME_PREFIX;
  const list = await deps.getItems(tabId);
  const files: ZipEntry[] = [];
  const savedKeys: string[] = [];
  // A selected audio that is missing from the archive must ALWAYS be reported
  const failed: string[] = [];

  for (let i = 0; i < targets.length; i++) {
    const { key, n } = targets[i];
    deps.progress(tabId, `Fetching ${i + 1}/${targets.length}...`);
    const item = list.find((it) => it.key === key);
    if (!item) {
      // Evicted (maxItemsPerTab) or cleared since the popup was rendered
      failed.push(`#${n}`);
      deps.onError?.("bulk", `#${n}: ${NOT_IN_LIST}`);
      continue;
    }
    try {
      files.push({
        name: entryName(item, n, prefix),
        data: await fetchWithTimeout(tabId, item, deps),
      });
      savedKeys.push(key);
    } catch (err) {
      failed.push(`#${n}`);
      deps.onError?.("bulk", `#${n}: ${errorMessage(err)}`);
    }
  }

  if (files.length === 0) {
    deps.progress(tabId, "Failed: no audio could be fetched (replay the voice messages).", true);
    return { saved: 0, failed };
  }

  deps.progress(tabId, "Building the ZIP...");
  await deps.saveBytes(
    buildZip(files),
    `${prefix}-${deps.stamp()}.zip`,
    ZIP_MIME,
    deps.saveAsBulk ?? true
  );
  await markSaved(tabId, savedKeys, deps);

  deps.progress(
    tabId,
    failed.length
      ? `${files.length} in the ZIP, failed: ${failed.join(", ")}`
      : `${files.length} audio file(s) in the ZIP`,
    true
  );
  return { saved: files.length, failed };
}

/**
 * The "saved" flag is only a display hint: failing to store it must never turn a
 * completed download into a reported error (the file is on disk).
 */
async function markSaved(tabId: number, keys: string[], deps: DownloadDeps): Promise<void> {
  try {
    await deps.markDownloaded?.(tabId, keys);
  } catch {
    // Ignored on purpose, see above
  }
}

/**
 * Runs one bulk download at a time and tells the caller when one is already running.
 * Create it once: `getDeps` is called for each run, so settings changed meanwhile apply.
 */
export function createBulkRunner(getDeps: () => DownloadDeps) {
  let running = false;
  return async function start(tabId: number, targets: DownloadTarget[]): Promise<void> {
    const deps = getDeps();
    if (running) {
      deps.progress(tabId, "A bulk download is already running, please wait.", true);
      return;
    }
    running = true;
    try {
      await runBulkDownload(tabId, targets, deps);
    } catch (err) {
      deps.onError?.("bulk", errorMessage(err));
      deps.progress(tabId, `Error: ${errorMessage(err)}`, true);
    } finally {
      running = false;
    }
  };
}

export async function runSingleDownload(
  tabId: number,
  target: DownloadTarget,
  deps: DownloadDeps
): Promise<DownloadOneResponse> {
  try {
    const item = (await deps.getItems(tabId)).find((it) => it.key === target.key);
    if (!item) {
      deps.onError?.("download", `#${target.n}: ${NOT_IN_LIST}`);
      return { ok: false, error: NOT_IN_LIST };
    }

    const filename = entryName(item, target.n, deps.filenamePrefix ?? DEFAULT_FILENAME_PREFIX);
    if (item.source === "net") {
      await deps.downloadUrl(item.url, filename);
    } else {
      const bytes = await fetchWithTimeout(tabId, item, deps);
      await deps.saveBytes(bytes, filename, item.contentType, false);
    }
    await markSaved(tabId, [target.key], deps);
    return { ok: true };
  } catch (err) {
    deps.onError?.("download", `#${target.n}: ${errorMessage(err)}`);
    return { ok: false, error: errorMessage(err) };
  }
}
