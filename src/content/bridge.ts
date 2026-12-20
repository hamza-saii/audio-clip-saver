// Isolated-world content script: relays messages between hook.ts (page) and the extension.

import { BRIDGE_SOURCE_TAG, MSG_TYPE } from "../shared/constants";
import type {
  BridgeGetPostMessage,
  GetDataMessage,
  GetDataResponse,
  PageAudioMessage,
} from "../shared/types";
import { parseHookMessage } from "./bridge-protocol";

const pending = new Map<string, (response: GetDataResponse) => void>();
let reqCounter = 0;

// Messages from the page are untrusted (any page script can post them): validated first
window.addEventListener("message", (e: MessageEvent<unknown>) => {
  if (e.source !== window) return;
  const msg = parseHookMessage(e.data);
  if (!msg) return;

  if (msg.kind === "found") {
    const outgoing: PageAudioMessage = { type: MSG_TYPE.PAGE_AUDIO, item: msg.item };
    chrome.runtime.sendMessage(outgoing).catch(() => {});
    return;
  }

  // Only answers to a request made by this bridge: an unknown reqId is ignored
  if (!pending.has(msg.reqId)) return;
  const cb = pending.get(msg.reqId);
  pending.delete(msg.reqId);
  if (typeof cb === "function") cb(msg.response);
});

chrome.runtime.onMessage.addListener(
  (
    msg: Partial<GetDataMessage> | undefined,
    _sender,
    sendResponse: (response: GetDataResponse) => void
  ) => {
    if (msg?.type !== MSG_TYPE.GET_DATA || !msg.id) return;
    reqCounter += 1;
    const reqId = `${Date.now()}-${reqCounter}`;
    pending.set(reqId, sendResponse);

    const outgoing: BridgeGetPostMessage = {
      source: BRIDGE_SOURCE_TAG,
      type: "get",
      id: msg.id,
      reqId,
    };
    window.postMessage(outgoing, "*");
    return true; // keep message channel open for async response
  }
);
