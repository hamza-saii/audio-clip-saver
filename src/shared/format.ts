// Pure formatting and filtering helpers for captured audio clips.

import type { AudioItem } from "./types";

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
