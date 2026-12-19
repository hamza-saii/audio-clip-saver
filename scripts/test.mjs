// Compile les tests TypeScript (tests/**/*.test.ts) avec esbuild puis les lance
// avec le lanceur intégré de Node (node --test).

import { spawnSync } from "node:child_process";
import { readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import * as esbuild from "esbuild";

const rootDir = process.cwd();
const outDir = resolve(rootDir, ".test-dist");

async function findTests(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await findTests(full)));
    else if (entry.name.endsWith(".test.ts")) out.push(full);
  }
  return out;
}

await rm(outDir, { recursive: true, force: true });
const entryPoints = await findTests(resolve(rootDir, "tests"));

await esbuild.build({
  entryPoints,
  outdir: outDir,
  outbase: resolve(rootDir, "tests"),
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  packages: "external",
  logLevel: "warning",
});

const files = entryPoints.map((f) =>
  join(outDir, f.slice(resolve(rootDir, "tests").length + 1).replace(/\.ts$/, ".mjs"))
);
const res = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
process.exit(res.status ?? 1);
