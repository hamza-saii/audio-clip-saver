# Changelog

All notable changes to **Audio Clip Saver** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0](https://github.com/hamza-saii/audio-clip-saver/compare/v0.1.0...v0.2.0) (2026-12-20)


### Features

* add options page, generic icons, centralized constants, and dev skills ([b8dad57](https://github.com/hamza-saii/audio-clip-saver/commit/b8dad5799e71bd1cf144494fc166516a56b25bb7))
* add roadmap/whats-new page, side panel, saved badges, filters, and duration ([68f6c53](https://github.com/hamza-saii/audio-clip-saver/commit/68f6c53e14999e363c30d6ff1321a0ff95281431))


### Bug Fixes

* keep popup cards across updates and make the side panel follow the tab ([f50e804](https://github.com/hamza-saii/audio-clip-saver/commit/f50e8042c911fe2714ab84e7cd991fea4279e311))

## [Unreleased]

### Added

- **What's New & Roadmap page** inside the extension (`whats-new.html`) listing highlights, shipped features, and upcoming TODO items.
- **Persistent Side Panel** (`chrome.sidePanel`) so the clip list stays open while scrolling through conversations; it follows the active tab of its window.
- **Saved/downloaded badge (`✓ Saved`)** to mark clips already exported in the current tab session.
- **Format & source filter bar** in the popup and side panel (`All`, extensions like `M4A` / `MP3` / `OGG`, and source `page` / `network` / `video`).
- **Clip duration display** (`0:18`, `1:24`) once an audio preview loads.
- **Context menu shortcut** to open the Audio Clip Saver side panel from any page.
- Repository `CHANGELOG.md` and `ROADMAP.md`.

## [0.1.0] - 2026-12-20

### Added

- Dual audio capture: network (`webRequest`) and in-page after decryption (`MAIN` world hook for `Blob` and `MediaSource`/DASH).
- Offscreen document `blob:` download pipeline to prevent 0-byte files above Chrome's ~2 MB `data:` URL limit.
- Single-ZIP bulk export (STORE mode) with per-audio fetch timeout and exact `#n` failure reporting.
- In-popup audio preview and per-tab session isolation with live badge counter.
- Options page (`chrome.storage.sync`) for allowed sites, excluded URLs, capture toggles, limits, filename prefix, timeout, `saveAs`, and theme (`dark` / `light` / `system`).
- Generic teal waveform icons (16, 32, 48, 128 px) and GitHub Actions CI + release workflows.
- Published to the [Chrome Web Store](https://chromewebstore.google.com/detail/audio-clip-saver/bgbemmfneocoffllgooaeloeccbclofl).
