<div align="center">

<img src="public/icons/icon.svg" alt="Audio Clip Saver logo" width="84" height="84" />

# Audio Clip Saver

**Capture, preview, and archive voice messages & audio tracks directly from your browser tab.**

Chrome Manifest V3 extension built with strict **TypeScript** — local-first, privacy-respecting, and able to export large selections into a single ZIP archive without 0-byte download failures.

[![CI](https://github.com/hamza-saii/audio-clip-saver/actions/workflows/ci.yml/badge.svg)](https://github.com/hamza-saii/audio-clip-saver/actions/workflows/ci.yml)
[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/bgbemmfneocoffllgooaeloeccbclofl?style=flat-square&logo=googlechrome&logoColor=white&label=Chrome%20Web%20Store&color=0d9488)](https://chromewebstore.google.com/detail/audio-clip-saver/bgbemmfneocoffllgooaeloeccbclofl)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)
[![Chrome MV3](<https://img.shields.io/badge/Chrome-116%2B%20(MV3)-4285F4?style=flat-square&logo=googlechrome&logoColor=white>)](public/manifest.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](tsconfig.json)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-10b981?style=flat-square)](CONTRIBUTING.md)

[Features](#features) • [Screenshots](#screenshots) • [Installation](#installation) • [Configuration](#configuration) • [Development](#development) • [Contributing](#contributing) • [Support](#support)

</div>

---

## Screenshots

|              Popup (Captured Audio & Bulk Export)              |               Options Page (Sites, Filters & Theme)                |
| :------------------------------------------------------------: | :----------------------------------------------------------------: |
| ![Audio Clip Saver popup](docs/screenshots/popup-1280x800.png) | ![Audio Clip Saver options](docs/screenshots/options-1280x800.png) |

**Side panel & right-click menu**: keep the list open next to the conversation.

![Audio Clip Saver side panel opened from the right-click menu](docs/screenshots/sidepanel-1280x800.png)

---

## Features

- **Dual audio detection**
  - **Network (`webRequest`)**: captures unencrypted audio streams (`.m4a`, `.mp3`, `.ogg`, `.wav`, `.aac`, `audioclip`).
  - **In-page (`MAIN` world hook)**: captures audio **after decryption** (e.g. end-to-end encrypted voice messages via `URL.createObjectURL`, media element `src`, and `MediaSource`/DASH tracks).
- **Reliable large downloads (no 0-byte files)**: routes binary saves through an **offscreen document `blob:` URL** instead of `data:` URLs (which Chrome truncates around ~2 MB).
- **Single-ZIP bulk export**: bundles all selected clips into **one** uncompressed `.zip` archive (STORE mode) so you get a single "Save as" dialog even when Chrome asks where to save each file.
- **Resilient batching**: each fetch has a configurable timeout (`FETCH_TIMEOUT_MS`); failed or evicted items are reported by their exact popup number (`#n`) without aborting the rest of the batch.
- **In-popup audio preview**: play captured clips right inside the popup before saving.
- **Per-tab isolation & live badge**: captured items are stored per tab in `chrome.storage.session` and cleared automatically when a tab closes.
- **Configurable Options page**: customize allowed hosts, excluded URL patterns, capture toggles, limits, timeouts, filename prefix, and light/dark/system theme (`chrome.storage.sync`).
- **Local-first & privacy-friendly**: zero analytics, zero tracking, zero external servers. All audio processing happens locally in your browser.
- **"Report a problem" page**: open it from the popup (⚑), the settings or What's New. It pre-fills a report with versions, settings and the last errors (every web address removed). You read and edit it, then send it by email, through a form, as a GitHub issue, or on the Chrome Web Store support tab. Nothing is sent automatically.

---

## Installation

### From Chrome Web Store (Recommended)

Install directly from the **[Chrome Web Store](https://chromewebstore.google.com/detail/audio-clip-saver/bgbemmfneocoffllgooaeloeccbclofl)**, then reload any already-open tab (`F5`).

### From Source (Developer Mode)

```bash
git clone https://github.com/hamza-saii/audio-clip-saver.git
cd audio-clip-saver
npm install
npm run build
```

Then in Chrome:

1. Open `chrome://extensions/`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select the generated `dist/` folder.
4. Reload any already-open tab (`F5`) so the content scripts attach.

> **Chrome version**: requires **Chrome 116 or newer** (`chrome.runtime.getContexts`).

---

## Configuration

Open the **Settings** page from the gear icon (`⚙`) in the popup or via `chrome://extensions/` → **Details** → **Extension options**.

| Setting                   | Default                          | Description                                                                             |
| ------------------------- | -------------------------------- | --------------------------------------------------------------------------------------- |
| **Allowed sites**         | Facebook / Messenger & CDN hosts | Match patterns or hostnames allowed for capture (subset of manifest `host_permissions`) |
| **Capture network audio** | `true`                           | Capture unencrypted audio via `webRequest`                                              |
| **Capture in-page audio** | `true`                           | Capture decrypted `Blob` / `MediaSource` audio                                          |
| **Max items per tab**     | `30`                             | Maximum entries retained in `chrome.storage.session` per tab (`1–200`)                  |
| **Min audio size**        | `1024` bytes                     | Ignore tiny probes/effects below this threshold                                         |
| **Excluded URL patterns** | `rsrc.php`, `/sound/`            | Substrings excluded from capture (one per line)                                         |
| **Filename prefix**       | `audio-clip`                     | Prefix used for saved audio files and `.zip` archives                                   |
| **Fetch timeout**         | `30000` ms                       | Per-audio timeout during downloads (`1000–300000`)                                      |
| **Ask where to save ZIP** | `true`                           | Open the "Save as" dialog for bulk ZIP exports                                          |
| **Theme**                 | `dark`                           | Visual theme for the popup and options pages (`dark` / `light` / `system`)              |

---

## How It Works

```mermaid
flowchart LR
  subgraph Page["Active Tab"]
    H["hook.ts (MAIN world)"] <-->|window.postMessage| B["bridge.ts (isolated)"]
  end
  subgraph Ext["Extension"]
    SW["background/index.ts (Service Worker)"]
    OS["offscreen/handler.ts (blob: URL)"]
    P["popup/popup.ts (UI)"]
    O["options/options.ts (Settings)"]
  end
  N["webRequest API"] --> SW
  B --> SW
  O -.->|chrome.storage.sync| SW
  P <--> SW
  SW -->|chunked base64| OS
  OS -->|chrome.downloads| D["Local File / ZIP"]
```

---

## Project Structure

```text
.
├── .agents/skills/              # Project skills (code review, TS & MV3 best practices)
├── .github/
│   ├── ISSUE_TEMPLATE/          # Bug report & feature request forms
│   ├── pull_request_template.md
│   └── workflows/ci.yml         # CI: typecheck, lint, format, tests, build
├── docs/screenshots/            # Store & README screenshots (1280x800 PNG)
├── public/
│   ├── icons/                   # Generic SVG & PNG icons (16, 32, 48, 128 px)
│   ├── manifest.json            # Chrome Manifest V3
│   ├── offscreen.html           # Offscreen document (blob: URL creation)
│   ├── options.html             # Settings page markup
│   ├── popup.html               # Popup markup
│   └── report.html              # "Report a problem" page markup
├── scripts/
│   ├── build.mjs                # esbuild bundler + static asset copier
│   ├── generate-icons.mjs       # Zero-dependency PNG icon generator
│   └── test.mjs                 # Bundles and runs tests (node --test)
├── src/
│   ├── background/
│   │   ├── audio-detect.ts      # Audio response detection (network)
│   │   ├── bulk.ts              # Bulk ZIP / single download orchestration
│   │   ├── error-log.ts         # Last errors for problem reports (session storage)
│   │   ├── http.ts              # HTTP header & byte-range URL helpers
│   │   ├── index.ts             # Service worker: wires chrome.* listeners
│   │   ├── offscreen-client.ts  # Reference-counted offscreen save client
│   │   ├── tab-items.ts         # Captured clips of each tab (session storage)
│   │   └── zip.ts               # CRC32 + STORE ZIP archive builder
│   ├── content/
│   │   ├── bridge-protocol.ts   # Validation of untrusted page messages
│   │   ├── bridge.ts            # Isolated-world message relay
│   │   └── hook.ts              # In-page audio capture (MAIN world)
│   ├── offscreen/
│   │   ├── handler.ts           # Reassembles chunks and creates blob: URLs
│   │   └── offscreen.ts         # Offscreen document entry point
│   ├── options/
│   │   ├── options.css          # Themeable options stylesheet
│   │   ├── options.ts           # Options page logic
│   │   └── settings-actions.ts  # Save / reset with error reporting
│   ├── popup/
│   │   ├── clip-card-view.ts    # DOM of one clip card (preview, download)
│   │   ├── clip-cards.ts        # Card cache reused across list updates
│   │   ├── popup.css            # Themeable popup stylesheet
│   │   ├── popup.ts             # Popup & side panel UI logic
│   │   └── view.ts              # Popup vs side panel helpers
│   ├── report/
│   │   ├── report.css           # Report page stylesheet (on top of options.css)
│   │   └── report.ts            # "Report a problem" page
│   ├── shared/
│   │   ├── audio-format.ts      # Audio formats: MIME / URL extension -> file extension
│   │   ├── audio-sniff.ts       # Audio recognition from a blob's first bytes
│   │   ├── base64.ts            # Chunked base64 (worker <-> offscreen)
│   │   ├── config.ts            # Typed settings, validation & host matching
│   │   ├── constants.ts         # Centralized constants & message types
│   │   ├── dom.ts               # Typed element lookup for extension pages
│   │   ├── errors.ts            # Message of a caught error
│   │   ├── format.ts            # Clip list formatting & filters
│   │   ├── report.ts            # Diagnostics text & report channel links
│   │   ├── roadmap.ts           # What's New & Roadmap data
│   │   └── types.ts             # Shared TypeScript contracts
│   └── whats-new/
│       ├── whats-new.css        # What's New page stylesheet
│       └── whats-new.ts         # What's New & Roadmap page
├── e2e/                         # End-to-end tests in Chromium (fake sites, harness)
├── tests/                       # Regression tests (incl. zip-reader & offscreen)
├── AGENTS.md                    # Rules for AI coding agents
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
├── SECURITY.md
└── package.json
```

---

## Development

### Prerequisites

- **Node.js 22 LTS**
- **npm**
- **Chrome 116+**

### Scripts

| Command                | Description                                                                  |
| ---------------------- | ---------------------------------------------------------------------------- |
| `npm install`          | Install dev dependencies                                                     |
| `npm run check`        | Run **all checks**: `typecheck`, `lint`, `format:check`, `test`, and `build` |
| `npm run typecheck`    | Strict TypeScript type checking for `src/` and `tests/`                      |
| `npm run lint`         | Run ESLint (`strictTypeChecked` + `stylisticTypeChecked`)                    |
| `npm run lint:fix`     | Auto-fix ESLint issues                                                       |
| `npm run format`       | Format files with Prettier                                                   |
| `npm run format:check` | Verify Prettier formatting                                                   |
| `npm test`             | Run regression tests with `node --test`                                      |
| `npm run test:e2e`     | Run end-to-end tests in Chromium with the built extension (see below)        |
| `npm run build`        | Bundle the extension into `dist/`                                            |
| `npm run watch`        | Rebuild on change with inline sourcemaps                                     |
| `npm run clean`        | Remove `dist/` and `.test-dist/`                                             |

### End-to-end tests

`npm run test:e2e` builds the extension, starts Chromium with `dist/` loaded, and drives
it like a user: a fake chat page plays clips, the popup downloads them, files are read
back from disk (ZIPs with their CRCs and `unzip -t`).

- **No real site is contacted.** The browser goes through a local proxy (`e2e/server.ts`)
  that answers for `www.messenger.com`, `*.fbcdn.net` and `*.fbsbx.com` with a throwaway
  certificate, so content scripts, host permissions and `webRequest` run as on the real sites.
- **Browser:** Playwright's Chromium. Install it once with `npx playwright install chromium`,
  or point to another Chromium with `E2E_CHROMIUM_PATH=/path/to/chrome`.
  Branded Google Chrome cannot load unpacked extensions from the command line.
- `E2E_HEADED=1` shows the window. `npm run test:e2e -- downloads` runs one file.
- Needs `openssl` (for the certificate). Not part of `npm run check`: CI runs it as its own job.

What they cannot cover: the real Messenger (login, changing markup, Meta's terms) and the
"Save as" dialog. Try a real voice message in Chrome before each release.

---

## Contributing

Contributions, bug reports, and feature suggestions are very welcome!

1. Fork the repository and create a new branch:
   ```bash
   git checkout -b feat/my-improvement
   ```
2. Make your changes following the repository conventions:
   - Code, comments, UI text, commit messages, and docs are in **English**.
   - Every bug fix comes with a regression test in `tests/`.
   - Keep `chrome.*` calls at the edges so core logic remains unit-testable.
3. Run the full verification suite:
   ```bash
   npm run check
   ```
4. Open a Pull Request describing the change and what was tested in Chrome vs. automated tests.

Please review [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) before submitting. For security issues, see [SECURITY.md](SECURITY.md).

---

## Support

If you find **Audio Clip Saver** useful:

- 💖 **Sponsor the project** on [GitHub Sponsors](https://github.com/sponsors/hamza-saii).
- 🌟 **Leave a review** on the [Chrome Web Store](https://chromewebstore.google.com/detail/audio-clip-saver/bgbemmfneocoffllgooaeloeccbclofl).
- ⭐ **Star the repository** to help others discover it.
- 🐛 **Report a bug** from the extension (⚑ in the popup), or suggest features via [GitHub Issues](https://github.com/hamza-saii/audio-clip-saver/issues).
- 🔀 **Share a PR** or help improve compatibility and documentation.

---

## Disclaimer

This project is not affiliated with, endorsed by, or sponsored by Meta Platforms, Inc. "Facebook" and "Messenger" are trademarks of Meta Platforms, Inc., used here only to describe compatibility.

It is intended for **personal archiving** of conversations you take part in. Always respect the privacy of others and applicable laws before saving or sharing any recording.

## License

Released under the [MIT License](LICENSE).
