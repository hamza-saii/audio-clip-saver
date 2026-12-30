// "Report a problem": diagnostics text and the links of each report channel.
// Nothing here sends anything: the user reads the report, edits it, then sends it
// through the channel of their choice. No URL ever goes into a report.

import { DEFAULT_CONFIG } from "./config";
import { PRODUCT_NAME } from "./constants";
import type { ExtensionConfig } from "./types";

export const REPO_URL = "https://github.com/hamza-saii/audio-clip-saver";
export const STORE_URL =
  "https://chromewebstore.google.com/detail/audio-clip-saver/bgbemmfneocoffllgooaeloeccbclofl";

/**
 * Channels that need a value only the maintainer can give. Left empty, the channel
 * is hidden from the report page.
 */
export const REPORT_CHANNELS = {
  /** Dedicated address that receives reports (public: it is in the extension). */
  email: "",
  /** Form link (Google Forms "Get pre-filled link" or Tally), and the query
   *  parameter of its report field, e.g. "entry.123456789". */
  form: {
    url: "https://docs.google.com/forms/d/e/1FAIpQLSdRo-LcZNSeINqMer-gxbohpyhkyrrDKyNFlGQxZwav2CiScw/viewform?usp=pp_url",
    reportParam: "entry.552072938",
  },
} as const;

/** GitHub issue form: its file and the ids of its fields (.github/ISSUE_TEMPLATE). */
export const GITHUB_ISSUE_FORM = {
  template: "bug_report.yml",
  fields: { what: "what", chrome: "chrome", version: "version", logs: "logs" },
} as const;

// Longest link each channel is known to accept (some mail apps stop near 2000)
export const MAX_URL_LENGTH = { email: 1800, form: 1800, github: 7500 } as const;

export const ERROR_LOG_MAX_ENTRIES = 20;
export const ERROR_MESSAGE_MAX_LENGTH = 300;
const TRUNCATED_MARK = "\n… (truncated: use Copy to get everything)";
const REDACTED_URL = "<url>";

export interface ErrorEntry {
  /** ISO time of the error. */
  at: string;
  /** Where it happened: "bulk", "download", "worker"... */
  where: string;
  message: string;
}

// Anything that looks like an address: scheme://..., blob:..., data:...
const URL_LIKE = /\b(?:[a-z][a-z0-9+.-]*:\/\/|blob:|data:)\S+/gi;

/** Text with every URL replaced: an address can name a conversation or a person. */
export function redactUrls(text: string): string {
  return text.replace(URL_LIKE, REDACTED_URL);
}

/** Error message as it is stored: no URL, one line, bounded length. */
export function cleanErrorMessage(message: string): string {
  const oneLine = redactUrls(message).replace(/\s+/g, " ").trim();
  return oneLine.length > ERROR_MESSAGE_MAX_LENGTH
    ? `${oneLine.slice(0, ERROR_MESSAGE_MAX_LENGTH - 1)}…`
    : oneLine;
}

/** Stored error entries, keeping only well-formed ones (storage content is untrusted). */
export function toErrorEntries(raw: unknown): ErrorEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is ErrorEntry =>
      typeof e === "object" &&
      e !== null &&
      typeof (e as ErrorEntry).at === "string" &&
      typeof (e as ErrorEntry).where === "string" &&
      typeof (e as ErrorEntry).message === "string"
  );
}

function onOff(value: boolean): string {
  return value ? "on" : "off";
}

function listSetting(value: readonly string[], defaults: readonly string[]): string {
  const isDefault = value.length === defaults.length && value.every((v, i) => v === defaults[i]);
  return isDefault ? "default" : `custom (${String(value.length)})`;
}

/**
 * Settings that help to reproduce a problem. Custom sites and exclusions are only
 * counted, and the filename prefix is left out: they may contain personal text.
 */
export function settingsSummary(config: ExtensionConfig): string {
  return [
    `network capture ${onOff(config.captureNetwork)}`,
    `page capture ${onOff(config.capturePage)}`,
    `max ${String(config.maxItemsPerTab)} clips/tab`,
    `min size ${String(config.minAudioSizeBytes)} B`,
    `timeout ${String(config.fetchTimeoutMs)} ms`,
    `ask where to save ZIP ${onOff(config.saveAsBulk)}`,
    `sites ${listSetting(config.allowedHosts, DEFAULT_CONFIG.allowedHosts)}`,
    `exclusions ${listSetting(config.excludedUrlPatterns, DEFAULT_CONFIG.excludedUrlPatterns)}`,
  ].join(", ");
}

export interface DiagnosticsInput {
  extensionVersion: string;
  chromeVersion: string;
  os: string;
  config: ExtensionConfig | null;
  errors: readonly ErrorEntry[];
}

export function buildDiagnostics(input: DiagnosticsInput): string {
  const lines = [
    `Extension: ${PRODUCT_NAME} ${input.extensionVersion}`,
    `Chrome: ${input.chromeVersion}`,
    `OS: ${input.os}`,
    `Settings: ${input.config ? settingsSummary(input.config) : "could not be read"}`,
    "",
  ];
  if (input.errors.length === 0) {
    lines.push("Recent errors: none recorded since Chrome started");
  } else {
    lines.push("Recent errors (newest first):");
    for (const e of input.errors) {
      lines.push(`- ${e.at} [${e.where}] ${cleanErrorMessage(e.message)}`);
    }
  }
  // Redacted again: a user-edited or older entry must not leak an address either
  return redactUrls(lines.join("\n"));
}

/** The whole report: the user's description, then the diagnostics. */
export function fullReport(description: string, diagnostics: string): string {
  const what = description.trim() || "(no description)";
  return `${what}\n\n--- Diagnostics ---\n${diagnostics.trim()}`;
}

/**
 * `text`, shortened with a visible mark so that `build(text)` stays within `maxLength`.
 * Returns the full text when it already fits.
 */
export function fitInUrl(text: string, maxLength: number, build: (t: string) => string): string {
  if (build(text).length <= maxLength) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (build(text.slice(0, mid) + TRUNCATED_MARK).length <= maxLength) low = mid;
    else high = mid - 1;
  }
  return text.slice(0, low) + TRUNCATED_MARK;
}

function query(params: Record<string, string>): string {
  // encodeURIComponent, not URLSearchParams: mailto: keeps "+" as a literal plus sign
  return Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
}

export interface ReportContent {
  description: string;
  diagnostics: string;
  extensionVersion: string;
  chromeVersion: string;
}

const SUBJECT = `${PRODUCT_NAME}: problem report`;

export function emailUrl(address: string, content: ReportContent): string {
  const build = (body: string) =>
    `mailto:${address}?${query({ subject: SUBJECT, body: fullReport(content.description, body) })}`;
  return build(fitInUrl(content.diagnostics, MAX_URL_LENGTH.email, build));
}

export function formUrl(
  form: { url: string; reportParam: string },
  content: ReportContent
): string {
  const separator = form.url.includes("?") ? "&" : "?";
  const build = (diag: string) =>
    `${form.url}${separator}${query({ [form.reportParam]: fullReport(content.description, diag) })}`;
  return build(fitInUrl(content.diagnostics, MAX_URL_LENGTH.form, build));
}

export function githubIssueUrl(content: ReportContent): string {
  const { fields } = GITHUB_ISSUE_FORM;
  const firstLine = content.description.trim().split("\n")[0]?.slice(0, 80) ?? "";
  const build = (logs: string) =>
    `${REPO_URL}/issues/new?${query({
      template: GITHUB_ISSUE_FORM.template,
      title: firstLine ? `Bug: ${firstLine}` : "Bug: ",
      [fields.what]: content.description.trim(),
      [fields.chrome]: content.chromeVersion,
      [fields.version]: content.extensionVersion,
      [fields.logs]: logs,
    })}`;
  return build(fitInUrl(content.diagnostics, MAX_URL_LENGTH.github, build));
}

/** The Store support tab cannot be pre-filled: the page copies the report first. */
export const STORE_SUPPORT_URL = `${STORE_URL}/support`;

export interface ChannelSettings {
  email: string;
  form: { url: string; reportParam: string };
}

/** Channels shown on the report page: email and form only once configured. */
export function availableChannels(channels: ChannelSettings): {
  email: boolean;
  form: boolean;
  github: true;
  store: true;
} {
  return {
    email: channels.email.trim() !== "",
    form: channels.form.url.trim() !== "" && channels.form.reportParam.trim() !== "",
    github: true,
    store: true,
  };
}

/** Chrome's full version from the browser brands, else from the user agent. */
export function chromeVersionFrom(
  brands: readonly { brand: string; version: string }[] | undefined,
  userAgent: string
): string {
  const known = ["Google Chrome", "Chromium", "Microsoft Edge", "Brave", "Opera"];
  const match = brands?.find((b) => known.includes(b.brand));
  if (match) return `${match.version} (${match.brand})`;
  return /Chrome\/([\d.]+)/.exec(userAgent)?.[1] ?? "unknown";
}
