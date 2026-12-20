// Single source of truth for the in-extension "What's New & Roadmap" page.
// Keep it in sync with CHANGELOG.md and ROADMAP.md: CURRENT_RELEASE lists only what
// the published version contains (tests check its version against package.json);
// features merged since then go in the "unreleased" group until the next release.

export interface ReleaseEntry {
  version: string;
  date: string;
  label: string;
  highlights: readonly string[];
}

export interface RoadmapGroup {
  id: "unreleased" | "shipped" | "next" | "future";
  title: string;
  badge: string;
  items: readonly string[];
}

export const CURRENT_RELEASE: ReleaseEntry = {
  version: "0.1.0",
  date: "2026-12-20",
  label: "Latest Release",
  highlights: [
    "Dual capture: network (webRequest) + decrypted in-page audio (Blob / MediaSource).",
    "Offscreen document blob: URL pipeline prevents 0-byte downloads above ~2 MB.",
    "Single-ZIP bulk export (STORE mode) with per-audio timeouts and #n error reporting.",
    "In-popup audio preview, per-tab isolation and live badge counter.",
    "Configurable Options page (allowed sites, exclusions, limits, filename prefix, and dark/light/system theme).",
  ],
};

export const ROADMAP_GROUPS: readonly RoadmapGroup[] = [
  {
    id: "unreleased",
    title: "Coming in the Next Release",
    badge: "Unreleased",
    items: [
      "Chrome Side Panel that stays open and follows the active tab",
      "Already-downloaded badge (✓ Saved) & clip duration display",
      "Format & source filter bar in popup and side panel",
      "Right-click context menu shortcut to open the side panel",
      "What's New & Roadmap page",
    ],
  },
  {
    id: "shipped",
    title: "Deployed & Ready",
    badge: "Shipped",
    items: [
      "Dual audio capture (network + decrypted Blob / MediaSource)",
      "Large download fix via reference-counted offscreen blob: URLs",
      "Single-ZIP bulk export with one Save as dialog",
      "In-popup audio preview & per-tab isolation with live badge",
      "Options page synced with chrome.storage.sync",
      "Generic teal waveform icons & neutral theme",
      "Chrome Web Store publication & GitHub Actions CI/release workflows",
    ],
  },
  {
    id: "next",
    title: "Upcoming (Short Term)",
    badge: "Planned",
    items: [
      "Configurable filename templates (e.g. {prefix}-{date}-{time}-{n})",
      "Keyboard shortcuts (commands API) to open the panel or save the latest clip",
      "Multi-site support via optional_host_permissions (Instagram DMs, WhatsApp Web)",
      "Internationalization (_locales/en, _locales/fr) for UI and store listing",
      "Optional inline Download button next to voice bubbles (opt-in in Settings)",
    ],
  },
  {
    id: "future",
    title: "Future & Research (v1.0+)",
    badge: "TODO",
    items: [
      "100% local voice transcription (Whisper via WebAssembly / WebGPU)",
      "Optional local format conversion (.m4a → .mp3 / .wav)",
      "Live tab audio capture fallback (chrome.tabCapture) for uninterceptable players",
    ],
  },
];
