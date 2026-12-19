// Typed extension configuration stored in chrome.storage.sync.
// Pure helpers are kept separate from chrome.* calls so they can be unit-tested.

import {
  CONFIG_STORAGE_KEY,
  DEFAULT_ALLOWED_HOSTS,
  DEFAULT_EXCLUDED_URL_PATTERNS,
  DEFAULT_FILENAME_PREFIX,
  FETCH_TIMEOUT_MS,
  MAX_ITEMS_PER_TAB,
  MIN_AUDIO_SIZE_BYTES,
} from "./constants";
import type { ExtensionConfig, ThemeMode } from "./types";

export const DEFAULT_CONFIG: ExtensionConfig = {
  allowedHosts: [...DEFAULT_ALLOWED_HOSTS],
  excludedUrlPatterns: [...DEFAULT_EXCLUDED_URL_PATTERNS],
  captureNetwork: true,
  capturePage: true,
  maxItemsPerTab: MAX_ITEMS_PER_TAB,
  minAudioSizeBytes: MIN_AUDIO_SIZE_BYTES,
  fetchTimeoutMs: FETCH_TIMEOUT_MS,
  filenamePrefix: DEFAULT_FILENAME_PREFIX,
  saveAsBulk: true,
  theme: "dark",
};

const VALID_THEMES = new Set<ThemeMode>(["system", "dark", "light"]);

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function sanitizeStringList(value: unknown, fallback: readonly string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  const cleaned = value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  return Array.from(new Set(cleaned));
}

export function sanitizeFilenamePrefix(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_FILENAME_PREFIX;
  const cleaned = value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || DEFAULT_FILENAME_PREFIX;
}

/** Merges arbitrary stored data with DEFAULT_CONFIG so schema upgrades never break. */
export function sanitizeConfig(raw: unknown): ExtensionConfig {
  const input = raw && typeof raw === "object" ? (raw as Partial<ExtensionConfig>) : {};
  const theme =
    typeof input.theme === "string" && VALID_THEMES.has(input.theme)
      ? input.theme
      : DEFAULT_CONFIG.theme;

  return {
    allowedHosts: sanitizeStringList(input.allowedHosts, DEFAULT_CONFIG.allowedHosts),
    excludedUrlPatterns: sanitizeStringList(
      input.excludedUrlPatterns,
      DEFAULT_CONFIG.excludedUrlPatterns
    ),
    captureNetwork:
      typeof input.captureNetwork === "boolean"
        ? input.captureNetwork
        : DEFAULT_CONFIG.captureNetwork,
    capturePage:
      typeof input.capturePage === "boolean" ? input.capturePage : DEFAULT_CONFIG.capturePage,
    maxItemsPerTab: clampInt(input.maxItemsPerTab, DEFAULT_CONFIG.maxItemsPerTab, 1, 200),
    minAudioSizeBytes: clampInt(
      input.minAudioSizeBytes,
      DEFAULT_CONFIG.minAudioSizeBytes,
      0,
      10 * 1024 * 1024
    ),
    fetchTimeoutMs: clampInt(input.fetchTimeoutMs, DEFAULT_CONFIG.fetchTimeoutMs, 1000, 300_000),
    filenamePrefix: sanitizeFilenamePrefix(input.filenamePrefix),
    saveAsBulk:
      typeof input.saveAsBulk === "boolean" ? input.saveAsBulk : DEFAULT_CONFIG.saveAsBulk,
    theme,
  };
}

/**
 * Matches a URL against a Chrome match pattern (e.g. "*://*.example.com/*")
 * or a plain hostname (e.g. "example.com").
 */
export function matchesHostPattern(url: string, pattern: string): boolean {
  const trimmed = pattern.trim();
  if (!trimmed) return false;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  // Plain hostname without scheme or path
  if (!trimmed.includes("://")) {
    const bare = trimmed.replace(/^\*\./, "").replace(/\/.*$/, "").toLowerCase();
    const host = parsed.hostname.toLowerCase();
    return host === bare || host.endsWith(`.${bare}`);
  }

  const escaped = trimmed.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  try {
    return new RegExp(`^${escaped}$`, "i").test(url);
  } catch {
    return false;
  }
}

export function matchesAllowedHosts(url: string, allowedHosts: readonly string[]): boolean {
  if (allowedHosts.length === 0) return false;
  return allowedHosts.some((pattern) => matchesHostPattern(url, pattern));
}

export function isExcludedUrl(url: string, excludedPatterns: readonly string[]): boolean {
  const lower = url.toLowerCase();
  return excludedPatterns.some((pattern) => {
    const p = pattern.trim().toLowerCase();
    return p.length > 0 && lower.includes(p);
  });
}

export function resolveEffectiveTheme(mode: ThemeMode): "dark" | "light" {
  if (mode === "dark" || mode === "light") return mode;
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
}

export function applyTheme(mode: ThemeMode): void {
  document.documentElement.dataset.theme = resolveEffectiveTheme(mode);
}

export async function loadConfig(): Promise<ExtensionConfig> {
  const data = await chrome.storage.sync.get(CONFIG_STORAGE_KEY);
  return sanitizeConfig(data[CONFIG_STORAGE_KEY]);
}

export async function saveConfig(config: ExtensionConfig): Promise<ExtensionConfig> {
  const sanitized = sanitizeConfig(config);
  await chrome.storage.sync.set({ [CONFIG_STORAGE_KEY]: sanitized });
  return sanitized;
}
