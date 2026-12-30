// Pure formatting and filtering helpers for captured audio clips.

import type { AudioItem, TimeFields } from "./types";

export type SourceFilter = "all" | "page" | "net" | "mse";

export interface ClipFilter {
  ext: string;
  source: SourceFilter;
}

/** Formats a duration in seconds as `M:SS` (or `H:MM:SS` for >= 1 hour). */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${ss}`;
  }
  return `${m}:${ss}`;
}

export function matchesClipFilter(item: AudioItem, filter: ClipFilter): boolean {
  if (filter.ext !== "all" && item.ext.toLowerCase() !== filter.ext.toLowerCase()) {
    return false;
  }
  if (filter.source === "all") return true;
  if (filter.source === "net") return item.source === "net";
  if (filter.source === "mse") return item.source === "page" && item.via === "mse";
  return item.source === "page" && item.via !== "mse";
}

export function uniqueExtensions(items: readonly AudioItem[]): string[] {
  return Array.from(new Set(items.map((item) => item.ext.toLowerCase()))).sort();
}

/** The clips stored for a tab: anything that is not a list counts as empty. */
export function toAudioItems(raw: unknown): AudioItem[] {
  return Array.isArray(raw) ? (raw as AudioItem[]) : [];
}

/** Capture time shown in the list ("14:31:52") and used in file names ("20261229143152", UTC). */
export function timeFields(date: Date): TimeFields {
  return {
    time: date.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
    stamp: date.toISOString().replace(/[-:T]/g, "").slice(0, 14),
  };
}

/** Size for the clip list: "412 KB", "1.24 MB", or "" when unknown (0). */
export function formatSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Where a clip was captured, as shown to the user. */
export function clipOrigin(item: AudioItem): "network" | "video" | "page" {
  if (item.source === "net") return "network";
  return item.via === "mse" ? "video" : "page";
}

/** Info line of a clip card: "#3 · 14:22:08 · M4A · 412 KB · page · 0:18". */
export function clipInfoText(item: AudioItem, n: number, duration = ""): string {
  return [
    `#${n}`,
    item.time,
    item.ext.toUpperCase(),
    formatSize(item.size),
    clipOrigin(item),
    duration,
  ]
    .filter((part) => part !== "")
    .join(" · ");
}
