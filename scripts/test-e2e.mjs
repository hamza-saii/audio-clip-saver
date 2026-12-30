// End-to-end tests: builds the extension, bundles e2e/**/*.e2e.ts with esbuild, then
// runs them one file at a time with Node's test runner. Each file starts Chromium with
// the built extension (see e2e/harness.ts). Not part of `npm test`: it needs a browser.
//   E2E_CHROMIUM_PATH=/path/to/chrome  use this Chromium instead of Playwright's own
//   E2E_HEADED=1                      show the browser window

import { spawnSync } from "node:child_process";
import { readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import * as esbuild from "esbuild";

const rootDir = process.cwd();
const e2eDir = resolve(rootDir, "e2e");
const outDir = resolve(rootDir, ".test-dist/e2e");

const build = spawnSync(process.execPath, ["scripts/build.mjs"], { stdio: "inherit" });
if (build.status !== 0) process.exit(build.status ?? 1);

const files = (await readdir(e2eDir)).filter((f) => f.endsWith(".e2e.ts"));
await rm(outDir, { recursive: true, force: true });
await esbuild.build({
  entryPoints: files.map((f) => join(e2eDir, f)),
  outdir: outDir,
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  packages: "external",
  logLevel: "warning",
});

const only = process.argv.slice(2);
const outFiles = files
  .filter((f) => only.length === 0 || only.some((o) => f.includes(o)))
  .map((f) => join(outDir, f.replace(/\.ts$/, ".mjs")));
const res = spawnSync(
  process.execPath,
  ["--test", "--test-concurrency=1", "--test-reporter=spec", ...outFiles],
  { stdio: "inherit" }
);
process.exit(res.status ?? 1);
