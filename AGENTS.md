# AGENTS.md — Audio Clip Saver

Rules for AI coding agents working on this repository. They come from real bugs: do not relax them without a reason.
Chrome Manifest V3 extension in TypeScript, bundled with esbuild. See the README for the layout.

## Commands

- `npm run typecheck`: types of sources and tests (`tests/tsconfig.json` adds Node types).
- `npm run lint` / `npm run format:check`: ESLint (strictTypeChecked) and Prettier.
- `npm test`: regression tests (esbuild bundles `tests/**/*.test.ts` into `.test-dist/`, then `node --test`).
- `npm run build`: builds the extension into `dist/`.
- `npm run check`: all of the above. **Run it before saying a task is done.**
- `npm run test:e2e`: end-to-end tests in Chromium with the built extension (`e2e/`). Run them when a change touches capture, downloads or an extension page.

## Download rules (bugs already hit)

1. **Never pass a `data:` URL to `chrome.downloads.download`.** Above ~2 MB (Chrome's URL length limit) the file is created empty (0 bytes) with no visible error.
   Bytes are saved through a `blob:` URL created in the offscreen document (`src/background/offscreen-client.ts`, `src/offscreen/`): a service worker has no `URL.createObjectURL`. Regular `http(s)` URLs may be downloaded directly.
2. **The popup never calls `chrome.downloads.download`.** It only receives `data:` URLs from the page, and it closes as soon as it loses focus (for example when the "Save as" dialog opens), which kills its loops and its blob URLs. Single and bulk downloads run in the service worker (`downloadOne`, `bulkDownload`). The popup only shows progress (`bulkProgress`, filtered by tab).
3. **Do not revoke the `blob:` URL or close the offscreen document before the download ends** (`complete` or `interrupted`). The document is reference-counted: it is closed only when the last save ends, and always closed in a `finally`, even if sending chunks failed.
4. **An interrupted download is an error.** A cancelled "Save as" dialog (`USER_CANCELED`) or a disk error must never be reported as a success.
5. **A bulk download produces ONE ZIP file.** If the user enabled "Ask where to save each file", Chrome opens one dialog per `downloads.download` call, even with `saveAs: false`.
6. **A failed audio does not block the batch, and every selected audio is accounted for.** Each fetch has a timeout (`FETCH_TIMEOUT_MS`). Audios that failed, timed out, or were evicted from the list since the popup was rendered are reported by the number the user saw (`#n`). The popup sends `{ key, n }` pairs.
7. **One bulk download at a time.** A second request gets a "already running" message for its own tab, never silence.
8. **An extension cannot choose an absolute folder.** `filename` is relative to the Downloads folder. Do not promise to "remember the location".
9. **Chrome 116 minimum** (`chrome.runtime.getContexts`). Keep `minimum_chrome_version` and the esbuild target in sync.

## Tests

- **Every fixed bug gets a regression test in `tests/` that fails without the fix.** Check it by reintroducing the bug temporarily.
- **Logic that touches `chrome.*` sits behind injected dependencies** (`DownloadDeps` in `bulk.ts`) or is tested with a fake `globalThis.chrome` (see `tests/offscreen-client.test.ts`).
- **Produced ZIP files are checked by reading them back** (`tests/helpers/zip-reader.ts`, CRC included), and with `unzip -t` when available.
- **End-to-end tests (`e2e/`) never contact a real site**: every host goes through the local proxy in `e2e/server.ts`. A new scenario uses the fixture page (`e2e/fixture-page.ts`) and the harness, not `page.route` mocks: clips must take the browser's real network path, as on the real sites.
- **All tests pass before saying the work is done.** Say what was only tested outside Chrome: nothing here replaces a real run in the browser.

## Dependency updates (Dependabot)

- **Before merging or fixing an update, check the peer dependencies** of the packages that depend on it: `npm view <package> peerDependencies`. Dependabot does not check them: it proposed TypeScript 7 while typescript-eslint requires `< 6.1`, and `npm ci` failed (PR #4).
- **When a version is incompatible, pin the highest compatible version** and add an `ignore` rule to `.github/dependabot.yml`, with a comment saying why and when to remove it. Never install with `--force` or `--legacy-peer-deps`.
- **Keep majors out of the minor/patch group.** Packages that peer-depend on each other (the ESLint stack) move together in their own group.
- **The `ignore` rule only works once it is on `main`**: Dependabot reads its configuration from the default branch.

## Conventions

- **Code, comments, UI text, commit messages and docs are in English** (public repository).
- **`chrome.runtime` message types live in `src/shared/types.ts`.** Messages for the offscreen document carry `target: "offscreen"`; every other context ignores them.
- **A new entry point is declared in three places**: `scripts/build.mjs`, the HTML file or manifest copied into `dist/`, and `tests/build.test.ts`.
- **Do not use "Facebook", "Messenger" or "FB" in the product name** (trademarks of Meta). Describing compatibility is fine.
- **Do not commit `dist/` or `.test-dist/`.**
