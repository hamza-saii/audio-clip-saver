import assert from "node:assert/strict";
import { test } from "node:test";
import { getHeader, toWholeResourceUrl } from "../src/background/http";
import { BYTE_RANGE_QUERY_PARAMS } from "../src/shared/constants";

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

test("toWholeResourceUrl: removes the range when every parameter is present", () => {
  assert.equal(
    toWholeResourceUrl("https://cdn.example/a.mp4?x=1&from=0&to=99", ["from", "to"]),
    "https://cdn.example/a.mp4?x=1"
  );
});

test("toWholeResourceUrl: leaves a partial range alone", () => {
  const url = "https://cdn.example/a.mp4?from=0&x=1";
  assert.equal(toWholeResourceUrl(url, ["from", "to"]), url);
});

test("toWholeResourceUrl: no range parameter removes nothing", () => {
  const url = "https://cdn.example/a.mp4?from=0";
  assert.equal(toWholeResourceUrl(url, []), url);
});

test("toWholeResourceUrl: returns an unparsable URL unchanged", () => {
  assert.equal(toWholeResourceUrl("not a url", ["from"]), "not a url");
});

test("toWholeResourceUrl: every DASH segment of a clip maps to the same URL", () => {
  const base = "https://video.xx.fbcdn.net/v/clip.mp4?oh=abc";
  const first = toWholeResourceUrl(`${base}&bytestart=0&byteend=999`, BYTE_RANGE_QUERY_PARAMS);
  const second = toWholeResourceUrl(`${base}&bytestart=1000&byteend=1999`, BYTE_RANGE_QUERY_PARAMS);
  assert.equal(first, base);
  assert.equal(second, base);
});

test("toWholeResourceUrl: keeps a lone bytestart (not a byte range)", () => {
  const url = "https://cdn.fbsbx.com/audioclip.mp4?bytestart=0";
  assert.equal(toWholeResourceUrl(url, BYTE_RANGE_QUERY_PARAMS), url);
});
