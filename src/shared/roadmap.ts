// Single source of truth for the in-extension "What's New & Roadmap" page.
// Kept free of chrome.* so it can be unit-tested.
//
// Each delivered feature records the version that ships it (`since`). The page
// compares it with the INSTALLED version (manifest): features of that version are
// "new", older ones "shipped", later ones "coming in the next release". A release
// (version bumped by release-please) therefore needs no edit here; a merged feature
// is added with the version its release will get (the open release PR shows it).

export interface Feature {
  text: string;
  /** First version that ships the feature (x.y.z). */
  since: string;
}

export interface PlannedGroup {
  id: "next" | "future";
  title: string;
  badge: string;
  items: readonly string[];
}

export const FEATURES: readonly Feature[] = [
  { since: "0.1.0", text: "Dual audio capture (network + decrypted Blob / MediaSource)" },
  { since: "0.1.0", text: "Large download fix via reference-counted offscreen blob: URLs" },
  { since: "0.1.0", text: "Single-ZIP bulk export with one Save as dialog and #n error reporting" },
  { since: "0.1.0", text: "In-popup audio preview & per-tab isolation with live badge" },
  { since: "0.1.0", text: "Options page synced with chrome.storage.sync (sites, limits, theme)" },
  { since: "0.1.0", text: "Generic teal waveform icons & dark / light / system theme" },
  { since: "0.2.0", text: "Chrome Side Panel that stays open and follows the active tab" },
  { since: "0.2.0", text: "Already-downloaded badge (✓ Saved) & clip duration display" },
  { since: "0.2.0", text: "Format & source filter bar in popup and side panel" },
  { since: "0.2.0", text: "Right-click context menu shortcut to open the side panel" },
  { since: "0.2.0", text: "What's New & Roadmap page" },
];

export const PLANNED_GROUPS: readonly PlannedGroup[] = [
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

const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)$/;

export function isVersion(value: string): boolean {
  return VERSION_RE.test(value);
}

/** Compares two x.y.z versions: negative, zero or positive like Array.sort. */
export function compareVersions(a: string, b: string): number {
  const pa = VERSION_RE.exec(a);
  const pb = VERSION_RE.exec(b);
  if (!pa || !pb) throw new Error(`Invalid version: ${!pa ? a : b}`);
  for (let i = 1; i <= 3; i++) {
    const diff = Number(pa[i]) - Number(pb[i]);
    if (diff !== 0) return diff;
  }
  return 0;
}

export interface FeaturesByStatus {
  /** Shipped by exactly the installed version. */
  current: string[];
  /** Shipped by an earlier version. */
  shipped: string[];
  /** Merged, but in a later version than the installed one. */
  upcoming: string[];
}

export function featuresByStatus(
  installedVersion: string,
  features: readonly Feature[] = FEATURES
): FeaturesByStatus {
  const result: FeaturesByStatus = { current: [], shipped: [], upcoming: [] };
  for (const feature of features) {
    const cmp = compareVersions(feature.since, installedVersion);
    if (cmp === 0) result.current.push(feature.text);
    else if (cmp < 0) result.shipped.push(feature.text);
    else result.upcoming.push(feature.text);
  }
  return result;
}
