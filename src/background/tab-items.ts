// Captured clips of each tab, kept in chrome.storage.session (newest first).
// The storage is injected: unit-tested in Node with an in-memory fake.

import { storageKeyForTab } from "../shared/constants";
import { timeFields, toAudioItems } from "../shared/format";
import type { AudioItem, NewAudioItem } from "../shared/types";

/** The part of chrome.storage.StorageArea this module uses. */
export interface ItemStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export interface TabItemStoreOptions {
  /** Read on every add: the setting can change while the worker runs. */
  maxItems(): number;
  /** Called with the new count after each add (toolbar badge). */
  onCountChanged?(tabId: number, count: number): Promise<void>;
  now?(): Date;
}

/**
 * Adds `item` at the top of the list, or, when an entry has the same key (another
 * segment of the same clip), only updates its size. Keeps at most `maxItems` entries.
 */
export function upsertItem(
  list: AudioItem[],
  item: NewAudioItem,
  maxItems: number,
  now: Date
): void {
  const existing = list.find((it) => it.key === item.key);
  if (existing) {
    if (item.size) existing.size = item.size;
    return;
  }
  list.unshift({ ...item, ...timeFields(now) });
  if (list.length > maxItems) list.length = maxItems;
}

/** Sets the "saved" flag on the entries whose key is in `keys`; true if one changed. */
export function markKeysDownloaded(list: AudioItem[], keys: ReadonlySet<string>): boolean {
  let changed = false;
  for (const item of list) {
    if (keys.has(item.key) && !item.downloaded) {
      item.downloaded = true;
      changed = true;
    }
  }
  return changed;
}

export function createTabItemStore(storage: ItemStorage, options: TabItemStoreOptions) {
  // Writes are serialized: two captures at once must not overwrite each other's list
  let queue: Promise<void> = Promise.resolve();
  function enqueue(task: () => Promise<void>): Promise<void> {
    queue = queue.then(task).catch(() => {});
    return queue;
  }

  async function get(tabId: number): Promise<AudioItem[]> {
    const key = storageKeyForTab(tabId);
    return toAudioItems((await storage.get(key))[key]);
  }

  function add(tabId: number, item: NewAudioItem): Promise<void> {
    return enqueue(async () => {
      const list = await get(tabId);
      upsertItem(list, item, options.maxItems(), options.now?.() ?? new Date());
      await storage.set({ [storageKeyForTab(tabId)]: list });
      await options.onCountChanged?.(tabId, list.length);
    });
  }

  function markDownloaded(tabId: number, keys: readonly string[]): Promise<void> {
    if (keys.length === 0) return Promise.resolve();
    const keySet = new Set(keys);
    return enqueue(async () => {
      const list = await get(tabId);
      if (markKeysDownloaded(list, keySet)) {
        await storage.set({ [storageKeyForTab(tabId)]: list });
      }
    });
  }

  return { get, add, markDownloaded };
}
