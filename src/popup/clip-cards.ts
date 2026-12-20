// Keyed cache of the clip cards shown by the popup / side panel.
// Kept free of DOM and chrome.* so it can be unit-tested.
//
// The list is re-synced every time the tab's items change in chrome.storage.session
// (new capture, "saved" flag, eviction). Rebuilding every card on each change stopped
// the preview being played, dropped the loaded previews and cleared the checkboxes:
// existing cards must be reused, and only new clips get a new card.

import { matchesClipFilter, type ClipFilter } from "../shared/format";
import type { AudioItem } from "../shared/types";

export interface ClipCard {
  /** Refreshes the card for the latest stored item and its displayed number. */
  update(item: AudioItem, n: number): void;
}

export interface ShownClip<C extends ClipCard> {
  key: string;
  /** Number shown to the user (#1 = oldest); sent back to the service worker. */
  n: number;
  card: C;
}

/** Numbers clips as the user sees them: storage is newest first, #1 is the oldest. */
export function numberClips(items: readonly AudioItem[]): { item: AudioItem; n: number }[] {
  return items.map((item, idx) => ({ item, n: items.length - idx }));
}

export class ClipCardCache<C extends ClipCard> {
  private readonly cards = new Map<string, C>();

  constructor(private readonly create: (item: AudioItem, n: number) => C) {}

  /**
   * Returns the cards to show, in display order. Cards of clips still stored are
   * reused (even while filtered out); cards of clips no longer stored are dropped.
   */
  sync(items: readonly AudioItem[], filter: ClipFilter): ShownClip<C>[] {
    const stored = new Set(items.map((item) => item.key));
    for (const key of this.cards.keys()) {
      if (!stored.has(key)) this.cards.delete(key);
    }

    const shown: ShownClip<C>[] = [];
    for (const { item, n } of numberClips(items)) {
      const existing = this.cards.get(item.key);
      if (existing) existing.update(item, n);
      if (!matchesClipFilter(item, filter)) continue;
      let card = existing;
      if (!card) {
        card = this.create(item, n);
        this.cards.set(item.key, card);
      }
      shown.push({ key: item.key, n, card });
    }
    return shown;
  }

  /** Forgets every card: the view now shows another tab. */
  reset(): void {
    this.cards.clear();
  }

  get size(): number {
    return this.cards.size;
  }
}
