// Verifies that the build outputs a coherent extension (offscreen, options, whats-new, sidePanel, and icons included).

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("build: manifest, offscreen, options, whats-new, and icons exist in dist/", () => {
  execFileSync(process.execPath, ["scripts/build.mjs"], { stdio: "pipe" });
  const manifest = JSON.parse(readFileSync("dist/manifest.json", "utf8"));
  assert.ok(manifest.permissions.includes("offscreen"), "missing offscreen permission");
  assert.ok(manifest.permissions.includes("downloads"));
  assert.ok(manifest.permissions.includes("sidePanel"), "missing sidePanel permission");
  assert.ok(manifest.permissions.includes("contextMenus"), "missing contextMenus permission");
  assert.equal(manifest.options_ui?.page, "options.html");
  assert.equal(manifest.side_panel?.default_path, "popup.html");
  // chrome.runtime.getContexts (offscreen-client.ts) only exists from Chrome 116
  assert.ok(
    Number(manifest.minimum_chrome_version) >= 116,
    "minimum_chrome_version must be >= 116"
  );
  for (const f of [
    "background.js",
    "popup.js",
    "popup.html",
    "popup.css",
    "options.js",
    "options.html",
    "options.css",
    "whats-new.js",
    "whats-new.html",
    "whats-new.css",
    "offscreen.html",
    "offscreen.js",
    "hook.js",
    "bridge.js",
    "icons/icon-16.png",
    "icons/icon-32.png",
    "icons/icon-48.png",
    "icons/icon-128.png",
  ]) {
    assert.ok(existsSync(`dist/${f}`), `dist/${f} missing`);
  }
  assert.match(readFileSync("dist/offscreen.html", "utf8"), /src="offscreen\.js"/);
  assert.match(readFileSync("dist/options.html", "utf8"), /src="options\.js"/);
  assert.match(readFileSync("dist/whats-new.html", "utf8"), /src="whats-new\.js"/);
});
