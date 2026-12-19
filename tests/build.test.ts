// Vérifie que le build produit une extension cohérente (offscreen compris).

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("build : manifest et fichiers offscreen présents dans dist/", () => {
  execFileSync(process.execPath, ["scripts/build.mjs"], { stdio: "pipe" });
  const manifest = JSON.parse(readFileSync("dist/manifest.json", "utf8"));
  assert.ok(manifest.permissions.includes("offscreen"), "permission offscreen manquante");
  assert.ok(manifest.permissions.includes("downloads"));
  // chrome.runtime.getContexts (offscreen-client.ts) only exists from Chrome 116
  assert.ok(
    Number(manifest.minimum_chrome_version) >= 116,
    "minimum_chrome_version must be >= 116"
  );
  for (const f of [
    "background.js",
    "popup.js",
    "popup.html",
    "offscreen.html",
    "offscreen.js",
    "hook.js",
    "bridge.js",
  ]) {
    assert.ok(existsSync(`dist/${f}`), `dist/${f} manquant`);
  }
  assert.match(readFileSync("dist/offscreen.html", "utf8"), /src="offscreen\.js"/);
});
