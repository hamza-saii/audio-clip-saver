import { cp, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import * as esbuild from "esbuild";

const isWatch = process.argv.includes("--watch");
const rootDir = process.cwd();
const outDir = resolve(rootDir, "dist");

const entryPoints = [
  { in: "src/background/index.ts", out: "background" },
  { in: "src/content/hook.ts", out: "hook" },
  { in: "src/content/bridge.ts", out: "bridge" },
  { in: "src/popup/popup.ts", out: "popup" },
  { in: "src/offscreen/offscreen.ts", out: "offscreen" },
];

async function copyStaticAssets() {
  await mkdir(outDir, { recursive: true });
  await cp(resolve(rootDir, "public/manifest.json"), resolve(outDir, "manifest.json"));
  await cp(resolve(rootDir, "public/popup.html"), resolve(outDir, "popup.html"));
  await cp(resolve(rootDir, "public/offscreen.html"), resolve(outDir, "offscreen.html"));
  await cp(resolve(rootDir, "src/popup/popup.css"), resolve(outDir, "popup.css"));
}

async function main() {
  await rm(outDir, { recursive: true, force: true });
  await copyStaticAssets();

  /** @type {esbuild.BuildOptions} */
  const buildOptions = {
    entryPoints,
    outdir: outDir,
    bundle: true,
    format: "iife",
    target: ["chrome116"],
    platform: "browser",
    sourcemap: isWatch ? "inline" : false,
    minify: !isWatch,
    logLevel: "info",
  };

  if (isWatch) {
    const ctx = await esbuild.context(buildOptions);
    await ctx.watch();
    console.log("Watching for changes...");
  } else {
    await esbuild.build(buildOptions);
    console.log("Build completed in dist/");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
