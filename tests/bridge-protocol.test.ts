// Regression tests for the page -> bridge messages (CodeQL alert #2, "unvalidated
// dynamic method call" in bridge.ts). Any page script can post the same messages as
// hook.ts: they are validated before use, and an extension like "../x" never reaches
// file or ZIP entry names.

import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHookMessage } from "../src/content/bridge-protocol";
import { HOOK_SOURCE_TAG } from "../src/shared/constants";

const found = (item: unknown) => ({ source: HOOK_SOURCE_TAG, type: "found", item });

test("a well-formed found message is kept", () => {
  assert.deepEqual(
    parseHookMessage(found({ id: "a-1", mime: "audio/mp4", ext: "M4A", size: 1234, via: "blob" })),
    {
      kind: "found",
      item: { id: "a-1", mime: "audio/mp4", ext: "m4a", size: 1234, via: "blob" },
    }
  );
});

test("an unsafe extension is dropped, never passed on to file names", () => {
  for (const ext of ["../../evil", "a/b", "m4a.exe ", "", "x".repeat(11)]) {
    const parsed = parseHookMessage(found({ id: "a", mime: "", ext, size: 1, via: "mse" }));
    assert.equal(parsed?.kind, "found");
    assert.equal(parsed.kind === "found" ? parsed.item.ext : null, "", `ext ${ext}`);
  }
});

test("malformed found messages are rejected", () => {
  assert.equal(parseHookMessage(found(null)), null);
  assert.equal(parseHookMessage(found({ id: "", via: "blob" })), null);
  assert.equal(parseHookMessage(found({ id: { toString: "x" }, via: "blob" })), null);
  assert.equal(parseHookMessage(found({ id: "a", via: "constructor" })), null);
  const parsed = parseHookMessage(found({ id: "a", via: "blob", size: -5, mime: 42 }));
  assert.deepEqual(parsed?.kind === "found" && parsed.item, {
    id: "a",
    via: "blob",
    mime: "",
    ext: "",
    size: 0,
  });
});

test("data messages: only a string reqId, a data: URL or an error string", () => {
  const data = (extra: object) => ({ source: HOOK_SOURCE_TAG, type: "data", ...extra });
  assert.deepEqual(parseHookMessage(data({ reqId: "1-1", dataUrl: "data:audio/mp4;base64,AA" })), {
    kind: "data",
    reqId: "1-1",
    response: { dataUrl: "data:audio/mp4;base64,AA" },
  });
  assert.deepEqual(parseHookMessage(data({ reqId: "1-1", error: "not found" })), {
    kind: "data",
    reqId: "1-1",
    response: { error: "not found" },
  });
  assert.deepEqual(parseHookMessage(data({ reqId: "1-1", dataUrl: "javascript:alert(1)" })), {
    kind: "data",
    reqId: "1-1",
    response: { error: "invalid response" },
  });
  assert.equal(parseHookMessage(data({ reqId: ["__proto__"] })), null);
  assert.equal(parseHookMessage(data({ reqId: "" })), null);
});

test("messages without the hook tag or with another type are ignored", () => {
  assert.equal(parseHookMessage(null), null);
  assert.equal(parseHookMessage("found"), null);
  assert.equal(parseHookMessage({ source: "other", type: "found", item: {} }), null);
  assert.equal(parseHookMessage({ source: HOOK_SOURCE_TAG, type: "get" }), null);
});
