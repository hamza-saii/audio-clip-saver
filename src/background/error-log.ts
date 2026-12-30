// Last errors of the extension, shown on the "Report a problem" page so a user can
// send them. Kept in chrome.storage.session (memory only, gone when Chrome closes),
// written by the service worker alone, with every URL removed before it is stored.

import { ERROR_LOG_STORAGE_KEY } from "../shared/constants";
import {
  cleanErrorMessage,
  ERROR_LOG_MAX_ENTRIES,
  toErrorEntries,
  type ErrorEntry,
} from "../shared/report";
import type { ItemStorage } from "./tab-items";

export interface ErrorLogOptions {
  maxEntries?: number;
  now?: () => Date;
}

export function createErrorLog(storage: ItemStorage, options: ErrorLogOptions = {}) {
  const maxEntries = options.maxEntries ?? ERROR_LOG_MAX_ENTRIES;
  const now = options.now ?? (() => new Date());
  // Serialized: two errors at once must not overwrite each other
  let queue: Promise<void> = Promise.resolve();

  return {
    /** Never throws: failing to log an error must not cause another one. */
    record(where: string, message: string): Promise<void> {
      const entry: ErrorEntry = {
        at: now().toISOString(),
        where,
        message: cleanErrorMessage(message),
      };
      queue = queue
        .then(async () => {
          const data = await storage.get(ERROR_LOG_STORAGE_KEY);
          const entries = [entry, ...toErrorEntries(data[ERROR_LOG_STORAGE_KEY])];
          await storage.set({ [ERROR_LOG_STORAGE_KEY]: entries.slice(0, maxEntries) });
        })
        .catch(() => {});
      return queue;
    },
  };
}
