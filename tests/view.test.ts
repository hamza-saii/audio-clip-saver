// Regression tests for the popup / side panel view helpers:
//  - the side panel must know it is the panel (its "Open in side panel" button
//    called window.close(), which closed the panel itself);
//  - chrome.sidePanel.open() must run synchronously from the click (an await before
//    it loses the user gesture, and the error was swallowed);
//  - a bulk download targets the tab the view shows, not the tab active now.

import assert from "node:assert/strict";
import { test } from "node:test";
import { MSG_TYPE } from "../src/shared/constants";
import { buildBulkRequest, createSidePanelOpener, viewModeOf } from "../src/popup/view";

test("viewModeOf: data-view=panel is the side panel, anything else the popup", () => {
  assert.equal(viewModeOf("panel"), "panel");
  assert.equal(viewModeOf(undefined), "popup");
  assert.equal(viewModeOf(""), "popup");
});

test("side panel opener calls open() synchronously from the click", () => {
  const calls: number[] = [];
  const handler = createSidePanelOpener({
    getWindowId: () => 7,
    open: (windowId) => {
      calls.push(windowId);
      return Promise.resolve();
    },
    onOpened: () => {},
    onError: () => {},
  });
  handler();
  assert.deepEqual(calls, [7], "open() must be called before the handler returns");
});

test("side panel opener: closes only after success, reports failures", async () => {
  const events: string[] = [];
  const opener = (open: () => Promise<void>) =>
    createSidePanelOpener({
      getWindowId: () => 1,
      open,
      onOpened: () => events.push("opened"),
      onError: (msg) => events.push(`error: ${msg}`),
    });

  opener(() => Promise.resolve())();
  opener(() => Promise.reject(new Error("no gesture")))();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(events, ["opened", "error: Could not open the side panel: no gesture"]);
});

test("side panel opener: unknown window is reported, not ignored", () => {
  const events: string[] = [];
  createSidePanelOpener({
    getWindowId: () => null,
    open: () => {
      events.push("open");
      return Promise.resolve();
    },
    onOpened: () => events.push("opened"),
    onError: () => events.push("error"),
  })();
  assert.deepEqual(events, ["error"]);
});

test("bulk request: shown tab, picked clips with the numbers the user saw", () => {
  const shown = [
    { key: "c", n: 3, picked: false },
    { key: "b", n: 2, picked: true },
    { key: "a", n: 1, picked: true },
  ];
  assert.deepEqual(buildBulkRequest(42, shown), {
    type: MSG_TYPE.BULK_DOWNLOAD,
    tabId: 42,
    targets: [
      { key: "b", n: 2 },
      { key: "a", n: 1 },
    ],
  });
});

test("bulk request: nothing picked means every shown clip; no tab or clip means none", () => {
  const shown = [
    { key: "b", n: 2, picked: false },
    { key: "a", n: 1, picked: false },
  ];
  assert.deepEqual(buildBulkRequest(5, shown)?.targets, [
    { key: "b", n: 2 },
    { key: "a", n: 1 },
  ]);
  assert.equal(buildBulkRequest(null, shown), null);
  assert.equal(buildBulkRequest(5, []), null);
});
