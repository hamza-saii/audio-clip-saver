import assert from "node:assert/strict";
import { test } from "node:test";
import { errorMessage } from "../src/shared/errors";

test("errorMessage: an Error's message, or the value as text", () => {
  assert.equal(errorMessage(new Error("boom")), "boom");
  assert.equal(errorMessage("plain"), "plain");
  assert.equal(errorMessage(42), "42");
  assert.equal(errorMessage(undefined), "undefined");
});
