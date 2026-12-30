// Entry point for the offscreen document (see offscreen-client.ts in the service worker).

import { OFFSCREEN_TARGET } from "../shared/constants";
import { errorMessage } from "../shared/errors";
import type { OffscreenMessage } from "../shared/types";
import { createOffscreenHandler } from "./handler";

const handle = createOffscreenHandler();

chrome.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
  if (
    !msg ||
    typeof msg !== "object" ||
    (msg as { target?: unknown }).target !== OFFSCREEN_TARGET
  ) {
    return;
  }
  try {
    sendResponse(handle(msg as OffscreenMessage));
  } catch (err) {
    sendResponse({ ok: false, error: errorMessage(err) });
  }
});
