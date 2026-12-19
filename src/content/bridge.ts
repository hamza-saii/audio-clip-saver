// Isolated-world content script: relays messages between hook.ts (page) and the extension.

import { BRIDGE_SOURCE_TAG, HOOK_SOURCE_TAG, MSG_TYPE } from "../shared/constants";
import type {
  BridgeGetPostMessage,
  GetDataMessage,
  GetDataResponse,
  HookPostMessage,
  PageAudioMessage,
} from "../shared/types";

const pending = new Map<string, (response: GetDataResponse) => void>();
let reqCounter = 0;

window.addEventListener("message", (e: MessageEvent<unknown>) => {
  const msg = e.data as Partial<HookPostMessage> | null;
  if (e.source !== window || msg?.source !== HOOK_SOURCE_TAG) return;

  if (msg.type === "found" && msg.item) {
    const outgoing: PageAudioMessage = { type: MSG_TYPE.PAGE_AUDIO, item: msg.item };
    chrome.runtime.sendMessage(outgoing).catch(() => {});
  } else if (msg.type === "data" && msg.reqId) {
    const cb = pending.get(msg.reqId);
    if (cb) {
      pending.delete(msg.reqId);
      cb(msg.error ? { error: msg.error } : { dataUrl: msg.dataUrl ?? "" });
    }
  }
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
