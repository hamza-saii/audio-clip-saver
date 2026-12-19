---
name: chrome-mv3-extension
description: >-
  Chrome Manifest V3 extension best practices for audio-clip-saver: service
  worker lifecycle, offscreen documents, content script worlds, permissions,
  options page, and security. Use when editing public/manifest.json, background
  workers, offscreen documents, content scripts, popup, or options pages.
---

# Chrome Manifest V3 Best Practices

Guidelines for building reliable, secure Chrome MV3 extensions (Chrome 116+).

## 1. Service Worker Lifecycle

- Never rely on in-memory globals for persistent data; store per-tab state in `chrome.storage.session` and user settings in `chrome.storage.sync`.
- Serialize read-modify-write storage updates through an async queue (`enqueue`) to prevent lost writes.
- Keep `minimum_chrome_version` (`116`) aligned with the esbuild target (`chrome116`).

## 2. Large Downloads & Offscreen Documents

- Never pass `data:` URLs to `chrome.downloads.download` (Chrome truncates them around ~2 MB and creates 0-byte files).
- Create `blob:` URLs inside the offscreen document (`src/offscreen/`), since service workers lack `URL.createObjectURL`.
- Reference-count the offscreen document and close it in a `finally` block only when the last download finishes (`complete` or `interrupted`).
- Always treat `interrupted` / `USER_CANCELED` as errors.

## 3. Content Scripts & Messaging

- Keep `MAIN` world (`src/content/hook.ts`) and isolated world (`src/content/bridge.ts`) as self-contained IIFE bundles.
- Validate `e.source === window` and protocol source tags on every `window.postMessage` listener.
- Offscreen messages must carry `target: "offscreen"` so other contexts ignore them.
- Return `true` from `chrome.runtime.onMessage` listeners **only** when calling `sendResponse` asynchronously.

## 4. Permissions, Options & Host Matching

- Follow least privilege: declare default host permissions in `public/manifest.json` and check user-configured allowed sites before capturing or displaying audio.
- Use `chrome.runtime.openOptionsPage()` from the popup to open the options page.
- Store user-configurable settings in `chrome.storage.sync` with typed defaults and merge/sanitize on read so schema upgrades never break existing users.

## 5. Security & UI

- Prefer `document.createElement` + `textContent` over `innerHTML` with dynamic data.
- Never use `eval`, `new Function`, or inline scripts (MV3 CSP).
- Respect product naming guidelines: do not use third-party trademarks (e.g. Facebook, Messenger, FB) in the extension name.
- Use neutral, generic icons and branding (PNG sizes 16, 32, 48, 128) declared in `public/manifest.json`.
