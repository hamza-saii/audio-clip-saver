// Verifies that the build outputs a coherent extension (offscreen, options, whats-new, report, side panel, and icons included).

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("build: manifest, offscreen, options, whats-new, report, and icons exist in dist/", () => {
  execFileSync(process.execPath, ["scripts/build.mjs"], { stdio: "pipe" });
  const manifest = JSON.parse(readFileSync("dist/manifest.json", "utf8"));
  assert.ok(manifest.permissions.includes("offscreen"), "missing offscreen permission");
  assert.ok(manifest.permissions.includes("downloads"));
  assert.ok(manifest.permissions.includes("sidePanel"), "missing sidePanel permission");
  assert.ok(manifest.permissions.includes("contextMenus"), "missing contextMenus permission");
  assert.equal(manifest.options_ui?.page, "options.html");
  // The panel needs its own page: popup.js hides "Open in side panel" there (data-view)
  assert.equal(manifest.side_panel?.default_path, "sidepanel.html");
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
    "sidepanel.html",
    "whats-new.js",
    "whats-new.html",
    "whats-new.css",
    "offscreen.html",
    "offscreen.js",
    "report.html",
    "report.js",
    "report.css",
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
  const report = readFileSync("dist/report.html", "utf8");
  assert.match(report, /src="report\.js"/);
  // The report page reuses the settings page's layout and theme
  assert.match(report, /href="options\.css"/);
  assert.match(report, /href="report\.css"/);

  const panel = readFileSync("dist/sidepanel.html", "utf8");
  assert.match(panel, /<body data-view="panel">/);
  assert.match(panel, /src="popup\.js"/);
  assert.doesNotMatch(readFileSync("dist/popup.html", "utf8"), /data-view/);
});
