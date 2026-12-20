// Options page: edits extension configuration stored in chrome.storage.sync.

import { applyTheme, DEFAULT_CONFIG, loadConfig, saveConfig } from "../shared/config";
import { WHATS_NEW_PATH } from "../shared/constants";
import type { ExtensionConfig, ThemeMode } from "../shared/types";

function getEl(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element: #${id}`);
  return el;
}

const form = getEl("optionsForm") as HTMLFormElement;
const allowedHostsEl = getEl("allowedHosts") as HTMLTextAreaElement;
const excludedUrlPatternsEl = getEl("excludedUrlPatterns") as HTMLTextAreaElement;
const captureNetworkEl = getEl("captureNetwork") as HTMLInputElement;
const capturePageEl = getEl("capturePage") as HTMLInputElement;
const maxItemsPerTabEl = getEl("maxItemsPerTab") as HTMLInputElement;
const minAudioSizeBytesEl = getEl("minAudioSizeBytes") as HTMLInputElement;
const filenamePrefixEl = getEl("filenamePrefix") as HTMLInputElement;
const fetchTimeoutMsEl = getEl("fetchTimeoutMs") as HTMLInputElement;
const saveAsBulkEl = getEl("saveAsBulk") as HTMLInputElement;
const themeEl = getEl("theme") as HTMLSelectElement;
const resetBtn = getEl("resetBtn") as HTMLButtonElement;
const whatsNewBtn = getEl("whatsNewBtn") as HTMLButtonElement;
const saveStatusEl = getEl("saveStatus");

function parseLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function populateForm(config: ExtensionConfig): void {
  allowedHostsEl.value = config.allowedHosts.join("\n");
  excludedUrlPatternsEl.value = config.excludedUrlPatterns.join("\n");
  captureNetworkEl.checked = config.captureNetwork;
  capturePageEl.checked = config.capturePage;
  maxItemsPerTabEl.value = String(config.maxItemsPerTab);
  minAudioSizeBytesEl.value = String(config.minAudioSizeBytes);
  filenamePrefixEl.value = config.filenamePrefix;
  fetchTimeoutMsEl.value = String(config.fetchTimeoutMs);
  saveAsBulkEl.checked = config.saveAsBulk;
  themeEl.value = config.theme;
  applyTheme(config.theme);
}

function readForm(): ExtensionConfig {
  return {
    allowedHosts: parseLines(allowedHostsEl.value),
    excludedUrlPatterns: parseLines(excludedUrlPatternsEl.value),
    captureNetwork: captureNetworkEl.checked,
    capturePage: capturePageEl.checked,
    maxItemsPerTab: Number(maxItemsPerTabEl.value),
    minAudioSizeBytes: Number(minAudioSizeBytesEl.value),
    filenamePrefix: filenamePrefixEl.value,
    fetchTimeoutMs: Number(fetchTimeoutMsEl.value),
    saveAsBulk: saveAsBulkEl.checked,
    theme: themeEl.value as ThemeMode,
  };
}

let statusTimer: ReturnType<typeof setTimeout> | undefined;
function showStatus(text: string): void {
  clearTimeout(statusTimer);
  saveStatusEl.textContent = text;
  statusTimer = setTimeout(() => {
    saveStatusEl.textContent = "";
  }, 2500);
}

themeEl.addEventListener("change", () => {
  applyTheme(themeEl.value as ThemeMode);
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void (async () => {
    const saved = await saveConfig(readForm());
    populateForm(saved);
    showStatus("Settings saved.");
  })();
});

resetBtn.addEventListener("click", () => {
  void (async () => {
    const saved = await saveConfig(DEFAULT_CONFIG);
    populateForm(saved);
    showStatus("Defaults restored.");
  })();
});

whatsNewBtn.addEventListener("click", () => {
  void chrome.tabs.create({ url: chrome.runtime.getURL(WHATS_NEW_PATH) });
});

void (async () => {
  const config = await loadConfig();
  populateForm(config);
})();
