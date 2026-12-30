// The error log behind "Report a problem": no URL is ever stored, it stays bounded,
// concurrent errors are all kept, and a storage failure never throws.

import assert from "node:assert/strict";
import { test } from "node:test";
import { createErrorLog } from "../src/background/error-log";
import type { ItemStorage } from "../src/background/tab-items";
import { ERROR_LOG_STORAGE_KEY } from "../src/shared/constants";
import type { ErrorEntry } from "../src/shared/report";

const NOW = new Date("2026-12-30T10:00:00Z");

/** In-memory storage whose reads resolve late, so overlapping writes would race. */
function fakeStorage(): ItemStorage & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  const later = () => new Promise((resolve) => setTimeout(resolve, 1));
  return {
    data,
    async get(key) {
      await later();
      return { [key]: structuredClone(data[key]) };
    },
    async set(items) {
      await later();
      Object.assign(data, structuredClone(items));
    },
  };
}

function entries(storage: { data: Record<string, unknown> }): ErrorEntry[] {
  return storage.data[ERROR_LOG_STORAGE_KEY] as ErrorEntry[];
}

test("error log: newest first, with time and place", async () => {
  const storage = fakeStorage();
  const log = createErrorLog(storage, { now: () => NOW });
  await log.record("bulk", "#1: boom");
  await log.record("download", "#2: HTTP 403");
  assert.deepEqual(entries(storage), [
    { at: "2026-12-30T10:00:00.000Z", where: "download", message: "#2: HTTP 403" },
    { at: "2026-12-30T10:00:00.000Z", where: "bulk", message: "#1: boom" },
  ]);
});

test("error log: URLs are removed before anything is stored", async () => {
  const storage = fakeStorage();
  const log = createErrorLog(storage, { now: () => NOW });
  await log.record(
    "worker",
    "Failed to fetch https://cdn.fbsbx.com/v/t59/audioclip-123.mp4?oh=secret and blob:https://www.messenger.com/abc"
  );
  const [entry] = entries(storage);
  assert.equal(entry.message, "Failed to fetch <url> and <url>");
  assert.doesNotMatch(JSON.stringify(storage.data), /fbsbx|messenger|secret/);
});

test("error log: keeps only the last entries", async () => {
  const storage = fakeStorage();
  const log = createErrorLog(storage, { maxEntries: 3, now: () => NOW });
  for (let i = 1; i <= 5; i++) await log.record("bulk", `#${i}`);
  assert.deepEqual(
    entries(storage).map((e) => e.message),
    ["#5", "#4", "#3"]
  );
});

test("error log: errors recorded at the same time are all kept", async () => {
  const storage = fakeStorage();
  const log = createErrorLog(storage, { now: () => NOW });
  await Promise.all([log.record("bulk", "a"), log.record("bulk", "b"), log.record("bulk", "c")]);
  assert.deepEqual(
    entries(storage)
      .map((e) => e.message)
      .sort(),
    ["a", "b", "c"]
  );
});

test("error log: a storage failure never throws and does not block later errors", async () => {
  const storage = fakeStorage();
  const realSet = storage.set.bind(storage);
  storage.set = () => Promise.reject(new Error("quota exceeded"));
  const log = createErrorLog(storage, { now: () => NOW });
  await log.record("bulk", "lost");
  storage.set = realSet;
  await log.record("bulk", "kept");
  assert.deepEqual(
    entries(storage).map((e) => e.message),
    ["kept"]
  );
});

test("error log: malformed stored entries are dropped", async () => {
  const storage = fakeStorage();
  storage.data[ERROR_LOG_STORAGE_KEY] = [{ at: 1 }, "junk", null];
  const log = createErrorLog(storage, { now: () => NOW });
  await log.record("bulk", "ok");
  assert.deepEqual(
    entries(storage).map((e) => e.message),
    ["ok"]
  );
});
