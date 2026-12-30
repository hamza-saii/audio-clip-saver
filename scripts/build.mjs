import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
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
  { in: "src/options/options.ts", out: "options" },
  { in: "src/whats-new/whats-new.ts", out: "whats-new" },
  { in: "src/offscreen/offscreen.ts", out: "offscreen" },
  { in: "src/report/report.ts", out: "report" },
];

// The side panel runs popup.js too, but must know it is the panel (its "Open in side
// panel" button would close it): sidepanel.html is popup.html with <body data-view="panel">.
async function writeSidePanelHtml() {
  const html = await readFile(resolve(rootDir, "public/popup.html"), "utf8");
  if (!html.includes("<body>")) throw new Error("public/popup.html: <body> tag not found");
  const panelHtml = html.replace("<body>", '<body data-view="panel">');
  await writeFile(resolve(outDir, "sidepanel.html"), panelHtml);
}

async function copyStaticAssets() {
  await mkdir(outDir, { recursive: true });
  await cp(resolve(rootDir, "public/manifest.json"), resolve(outDir, "manifest.json"));
  await cp(resolve(rootDir, "public/popup.html"), resolve(outDir, "popup.html"));
  await cp(resolve(rootDir, "public/options.html"), resolve(outDir, "options.html"));
  await writeSidePanelHtml();
  await cp(resolve(rootDir, "public/whats-new.html"), resolve(outDir, "whats-new.html"));
  await cp(resolve(rootDir, "public/offscreen.html"), resolve(outDir, "offscreen.html"));
  await cp(resolve(rootDir, "public/report.html"), resolve(outDir, "report.html"));
  await cp(resolve(rootDir, "public/icons"), resolve(outDir, "icons"), { recursive: true });
  await cp(resolve(rootDir, "src/popup/popup.css"), resolve(outDir, "popup.css"));
  await cp(resolve(rootDir, "src/options/options.css"), resolve(outDir, "options.css"));
  await cp(resolve(rootDir, "src/whats-new/whats-new.css"), resolve(outDir, "whats-new.css"));
  await cp(resolve(rootDir, "src/report/report.css"), resolve(outDir, "report.css"));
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
