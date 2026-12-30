// Options page: edits extension configuration stored in chrome.storage.sync.

import { applyTheme, DEFAULT_CONFIG, loadConfig, saveConfig } from "../shared/config";
import { WHATS_NEW_PATH } from "../shared/constants";
import { requiredElement } from "../shared/dom";
import { errorMessage } from "../shared/errors";
import type { ExtensionConfig, ThemeMode } from "../shared/types";
import { createSettingsActions } from "./settings-actions";

const form = requiredElement("optionsForm", HTMLFormElement);
const allowedHostsEl = requiredElement("allowedHosts", HTMLTextAreaElement);
const excludedUrlPatternsEl = requiredElement("excludedUrlPatterns", HTMLTextAreaElement);
const captureNetworkEl = requiredElement("captureNetwork", HTMLInputElement);
const capturePageEl = requiredElement("capturePage", HTMLInputElement);
const maxItemsPerTabEl = requiredElement("maxItemsPerTab", HTMLInputElement);
const minAudioSizeBytesEl = requiredElement("minAudioSizeBytes", HTMLInputElement);
const filenamePrefixEl = requiredElement("filenamePrefix", HTMLInputElement);
const fetchTimeoutMsEl = requiredElement("fetchTimeoutMs", HTMLInputElement);
const saveAsBulkEl = requiredElement("saveAsBulk", HTMLInputElement);
const themeEl = requiredElement("theme", HTMLSelectElement);
const resetBtn = requiredElement("resetBtn", HTMLButtonElement);
const whatsNewBtn = requiredElement("whatsNewBtn", HTMLButtonElement);
const saveStatusEl = requiredElement("saveStatus");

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

const STATUS_VISIBLE_MS = 2500;
let statusTimer: ReturnType<typeof setTimeout> | undefined;
function showStatus(text: string): void {
  clearTimeout(statusTimer);
  saveStatusEl.textContent = text;
  statusTimer = setTimeout(() => {
    saveStatusEl.textContent = "";
  }, STATUS_VISIBLE_MS);
}

const settings = createSettingsActions({ save: saveConfig, populate: populateForm, showStatus });

themeEl.addEventListener("change", () => {
  applyTheme(themeEl.value as ThemeMode);
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void settings.save(readForm());
});

resetBtn.addEventListener("click", () => {
  void settings.reset(DEFAULT_CONFIG);
});

whatsNewBtn.addEventListener("click", () => {
  void chrome.tabs.create({ url: chrome.runtime.getURL(WHATS_NEW_PATH) });
});

void loadConfig()
  .then(populateForm)
  .catch((err: unknown) => {
    showStatus(`Could not load the settings: ${errorMessage(err)}`);
  });
