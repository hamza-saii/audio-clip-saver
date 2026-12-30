// Helpers for the two views sharing popup.ts: the toolbar popup and the side panel.
// Kept free of DOM and chrome.* so they can be unit-tested.

import { MSG_TYPE } from "../shared/constants";
import { errorMessage } from "../shared/errors";
import type { BulkDownloadMessage } from "../shared/types";

export type ViewMode = "popup" | "panel";

/**
 * The side panel loads sidepanel.html, generated at build time from popup.html
 * with `<body data-view="panel">`.
 */
export function viewModeOf(dataView: string | undefined): ViewMode {
  return dataView === "panel" ? "panel" : "popup";
}

export interface SidePanelOpenerDeps {
  /** Window of this popup, read once at load time. */
  getWindowId: () => number | null;
  open: (windowId: number) => Promise<void>;
  onOpened: () => void;
  onError: (message: string) => void;
}

/**
 * Click handler opening the side panel. chrome.sidePanel.open() is only allowed
 * in response to a user gesture, and an `await` before it loses the gesture:
 * it must be called synchronously from the click, with a window id known in advance.
 */
export function createSidePanelOpener(deps: SidePanelOpenerDeps): () => void {
  return () => {
    const windowId = deps.getWindowId();
    if (windowId === null) {
      deps.onError("Could not open the side panel: try again.");
      return;
    }
    deps.open(windowId).then(deps.onOpened, (err: unknown) => {
      deps.onError(`Could not open the side panel: ${errorMessage(err)}`);
    });
  };
}

/**
 * Bulk request for the tab this view shows (not whatever tab is active now: the
 * side panel stays open across tab switches, and the keys belong to the shown tab).
 */
export function buildBulkRequest(
  shownTabId: number | null,
  shown: readonly { key: string; n: number; picked: boolean }[]
): BulkDownloadMessage | null {
  if (shownTabId === null || shown.length === 0) return null;
  const picked = shown.filter((clip) => clip.picked);
  const targets = picked.length > 0 ? picked : shown;
  return {
    type: MSG_TYPE.BULK_DOWNLOAD,
    tabId: shownTabId,
    targets: targets.map(({ key, n }) => ({ key, n })),
  };
}
