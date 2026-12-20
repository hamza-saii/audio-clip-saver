// Single source of truth for the in-extension "What's New & Roadmap" page.

export interface ReleaseEntry {
  version: string;
  date: string;
  label: string;
  highlights: readonly string[];
}

export interface RoadmapGroup {
  id: "shipped" | "next" | "future";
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
    "Persistent Chrome Side Panel, Saved (✓) indicator, duration display, and format/source filters.",
    "Configurable Options page (allowed sites, exclusions, limits, filename prefix, and dark/light/system theme).",
    "What's New & Roadmap page plus right-click context menu shortcut.",
  ],
};

export const ROADMAP_GROUPS: readonly RoadmapGroup[] = [
  {
    id: "shipped",
    title: "Deployed & Ready",
    badge: "Shipped",
    items: [
      "Dual audio capture (network + decrypted Blob / MediaSource)",
      "Large download fix via reference-counted offscreen blob: URLs",
      "Single-ZIP bulk export with one Save as dialog",
      "In-popup audio preview & per-tab isolation with live badge",
      "Chrome Side Panel that stays open while scrolling",
      "Already-downloaded badge (✓ Saved) & clip duration display",
      "Format & source filter bar in popup and side panel",
      "Options page synced with chrome.storage.sync",
      "Generic teal waveform icons & neutral theme",
      "Right-click context menu shortcut",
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
