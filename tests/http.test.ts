import assert from "node:assert/strict";
import { test } from "node:test";
import { getHeader } from "../src/background/http";

test("getHeader: matches the name case-insensitively", () => {
  const headers = [{ name: "Content-Type", value: "audio/mp4" }];
  assert.equal(getHeader(headers, "content-type"), "audio/mp4");
  assert.equal(getHeader(headers, "CONTENT-TYPE"), "audio/mp4");
});

test("getHeader: returns the first header when the name repeats", () => {
  const headers = [
    { name: "content-length", value: "10" },
    { name: "Content-Length", value: "20" },
  ];
  assert.equal(getHeader(headers, "Content-Length"), "10");
});

test("getHeader: returns an empty string when absent or without a value", () => {
  assert.equal(getHeader(undefined, "content-type"), "");
  assert.equal(getHeader([], "content-type"), "");
  assert.equal(getHeader([{ name: "content-type" }], "content-type"), "");
});
