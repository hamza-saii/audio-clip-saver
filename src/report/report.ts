// "Report a problem" page: shows the diagnostics, lets the user edit them, and builds
// one link per channel. Nothing is sent from here: each link opens the user's email
// app, a form, GitHub or the Chrome Web Store, with the report for them to send.

import { followThemeSetting, loadConfig } from "../shared/config";
import { ERROR_LOG_STORAGE_KEY } from "../shared/constants";
import { requiredElement } from "../shared/dom";
import { errorMessage } from "../shared/errors";
import {
  availableChannels,
  buildDiagnostics,
  chromeVersionFrom,
  emailUrl,
  formUrl,
  fullReport,
  githubIssueUrl,
  REPORT_CHANNELS,
  STORE_SUPPORT_URL,
  toErrorEntries,
  type ReportContent,
} from "../shared/report";

const COPY_STATUS_VISIBLE_MS = 4000;

const descriptionEl = requiredElement("description", HTMLTextAreaElement);
const diagnosticsEl = requiredElement("diagnostics", HTMLTextAreaElement);
const emailLink = requiredElement("emailLink", HTMLAnchorElement);
const formLink = requiredElement("formLink", HTMLAnchorElement);
const githubLink = requiredElement("githubLink", HTMLAnchorElement);
const storeLink = requiredElement("storeLink", HTMLAnchorElement);
const copyBtn = requiredElement("copyBtn", HTMLButtonElement);
const copyStatus = requiredElement("copyStatus");

const extensionVersion = chrome.runtime.getManifest().version;
let chromeVersion = "unknown";

// navigator.userAgentData is not in TypeScript's DOM types yet
interface UserAgentData {
  getHighEntropyValues(hints: string[]): Promise<{
    fullVersionList?: { brand: string; version: string }[];
  }>;
}

async function readChromeVersion(): Promise<string> {
  const uaData = (navigator as Navigator & { userAgentData?: UserAgentData }).userAgentData;
  const values = await uaData?.getHighEntropyValues(["fullVersionList"]).catch(() => undefined);
  return chromeVersionFrom(values?.fullVersionList, navigator.userAgent);
}

async function readOs(): Promise<string> {
  try {
    const info = await chrome.runtime.getPlatformInfo();
    return `${info.os} ${info.arch}`;
  } catch {
    return "unknown";
  }
}

async function readErrors() {
  try {
    const data = await chrome.storage.session.get(ERROR_LOG_STORAGE_KEY);
    return toErrorEntries(data[ERROR_LOG_STORAGE_KEY]);
  } catch {
    return [];
  }
}

function content(): ReportContent {
  return {
    description: descriptionEl.value,
    diagnostics: diagnosticsEl.value,
    extensionVersion,
    chromeVersion,
  };
}

const shown = availableChannels(REPORT_CHANNELS);
emailLink.hidden = !shown.email;
formLink.hidden = !shown.form;
storeLink.href = STORE_SUPPORT_URL;

// Links follow what the user typed, so a click always sends the text on screen
function updateLinks(): void {
  const c = content();
  if (shown.email) emailLink.href = emailUrl(REPORT_CHANNELS.email, c);
  if (shown.form) formLink.href = formUrl(REPORT_CHANNELS.form, c);
  githubLink.href = githubIssueUrl(c);
}

let statusTimer: ReturnType<typeof setTimeout> | undefined;
function showCopyStatus(text: string): void {
  copyStatus.textContent = text;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    copyStatus.textContent = "";
  }, COPY_STATUS_VISIBLE_MS);
}

async function copyReport(): Promise<boolean> {
  const c = content();
  try {
    await navigator.clipboard.writeText(fullReport(c.description, c.diagnostics));
    showCopyStatus("Report copied.");
    return true;
  } catch (err) {
    showCopyStatus(`Could not copy: ${errorMessage(err)}. Select the text and copy it.`);
    return false;
  }
}

descriptionEl.addEventListener("input", updateLinks);
diagnosticsEl.addEventListener("input", updateLinks);
copyBtn.addEventListener("click", () => {
  void copyReport();
});
// The Store support form cannot be pre-filled: copy the report, the link still opens
storeLink.addEventListener("click", () => {
  void copyReport();
});

async function init(): Promise<void> {
  const [version, os, config, errors] = await Promise.all([
    readChromeVersion(),
    readOs(),
    loadConfig().catch(() => null),
    readErrors(),
  ]);
  chromeVersion = version;
  diagnosticsEl.value = buildDiagnostics({
    extensionVersion,
    chromeVersion,
    os,
    config,
    errors,
  });
  updateLinks();
}

followThemeSetting();
updateLinks();
void init();
