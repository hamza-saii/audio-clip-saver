# Roadmap & TODO

Planned improvements for **Audio Clip Saver**, organized by priority. Have an idea? Open an issue or join [GitHub Discussions](https://github.com/hamza-saii/audio-clip-saver/discussions).

## Shipped in v0.1.0

- [x] Dual capture: network (`webRequest`) + decrypted in-page (`Blob` / `MediaSource`)
- [x] Reliable large downloads via offscreen document `blob:` URLs (no 0-byte files)
- [x] Single-ZIP bulk export (STORE mode, one "Save as" dialog)
- [x] Per-audio fetch timeout and `#n` error reporting
- [x] In-popup audio preview & per-tab isolation with live badge counter
- [x] Options page synced via `chrome.storage.sync` (hosts, filters, limits, theme)
- [x] Generic teal waveform icons & neutral theme (dark / light / system)
- [x] Published on the Chrome Web Store + automated CI/release workflows

## Unreleased (merged, coming in the next version)

- [x] Built-in **What's New & Roadmap** page inside the extension
- [x] **Chrome Side Panel** (`chrome.sidePanel`) that stays open and follows the active tab
- [x] **Already-downloaded indicator (`✓ Saved`)** per clip
- [x] **Format & source filter bar** in the popup / side panel
- [x] **Clip duration display** (`0:18`, `1:24`) once preview loads
- [x] **Context menu entry** to open the Audio Clip Saver side panel

## Next Up (Short Term)

- [ ] **Configurable filename templates** (e.g. `{prefix}-{date}-{time}-{n}`, `{prefix}-{tab}-{n}`)
- [ ] **Keyboard shortcuts** (`commands` API) to open the panel or save the latest clip
- [ ] **Multi-site support via `optional_host_permissions`** (e.g. Instagram DMs, WhatsApp Web) with on-demand permission prompts
- [ ] **Internationalization (`_locales/en`, `_locales/fr`)** for UI and Chrome Web Store listing
- [ ] **Optional inline Download button** next to voice message bubbles (opt-in in Settings)

## Future / Research (v1.0+)

- [ ] **100% local voice transcription** (Whisper via WebAssembly / WebGPU in the offscreen document)
- [ ] **Optional local format conversion** (e.g. `.m4a` → `.mp3` / `.wav`)
- [ ] **Live tab capture fallback (`chrome.tabCapture`)** for players that cannot be intercepted via network or `Blob`
