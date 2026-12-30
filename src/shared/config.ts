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

/** Accepted range of each numeric setting: stored values outside it are clamped. */
export const CONFIG_LIMITS = {
  maxItemsPerTab: { min: 1, max: 200 },
  minAudioSizeBytes: { min: 0, max: 10 * 1024 * 1024 },
  fetchTimeoutMs: { min: 1000, max: 300_000 },
} as const;

function booleanOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function clampInt(
  value: unknown,
  fallback: number,
  { min, max }: { readonly min: number; readonly max: number }
): number {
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
    captureNetwork: booleanOr(input.captureNetwork, DEFAULT_CONFIG.captureNetwork),
    capturePage: booleanOr(input.capturePage, DEFAULT_CONFIG.capturePage),
    maxItemsPerTab: clampInt(
      input.maxItemsPerTab,
      DEFAULT_CONFIG.maxItemsPerTab,
      CONFIG_LIMITS.maxItemsPerTab
    ),
    minAudioSizeBytes: clampInt(
      input.minAudioSizeBytes,
      DEFAULT_CONFIG.minAudioSizeBytes,
      CONFIG_LIMITS.minAudioSizeBytes
    ),
    fetchTimeoutMs: clampInt(
      input.fetchTimeoutMs,
      DEFAULT_CONFIG.fetchTimeoutMs,
      CONFIG_LIMITS.fetchTimeoutMs
    ),
    filenamePrefix: sanitizeFilenamePrefix(input.filenamePrefix),
    saveAsBulk: booleanOr(input.saveAsBulk, DEFAULT_CONFIG.saveAsBulk),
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

  return matchPatternRegExp(trimmed)?.test(url) ?? false;
}

// Patterns are checked on every monitored network request: each is compiled once
const compiledPatterns = new Map<string, RegExp | null>();

function matchPatternRegExp(pattern: string): RegExp | null {
  let re = compiledPatterns.get(pattern);
  if (re === undefined) {
    const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
    try {
      re = new RegExp(`^${escaped}$`, "i");
    } catch {
      re = null;
    }
    compiledPatterns.set(pattern, re);
  }
  return re;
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

/** Applies the stored theme to this page now, and again whenever the setting changes. */
export function followThemeSetting(): void {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "sync" || !(CONFIG_STORAGE_KEY in changes)) return;
    applyTheme(sanitizeConfig(changes[CONFIG_STORAGE_KEY].newValue).theme);
  });
  void loadConfig()
    .then((cfg) => {
      applyTheme(cfg.theme);
    })
    .catch(() => {});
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
