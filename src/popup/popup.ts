// Popup UI: lists audio tracks detected on the active tab with preview and download actions.

import { applyTheme, loadConfig, sanitizeConfig } from "../shared/config";
import { CONFIG_STORAGE_KEY, MSG_TYPE, storageKeyForTab } from "../shared/constants";
import type {
  AudioItem,
  BulkDownloadMessage,
  DownloadOneMessage,
  DownloadOneResponse,
  GetDataMessage,
  GetDataResponse,
  RuntimeMessage,
} from "../shared/types";

interface EntryRef {
  check: HTMLInputElement;
  key: string;
  n: number;
}

function getRequiredElement(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element: #${id}`);
  return el;
}

const listEl = getRequiredElement("list") as HTMLDivElement;
const bulkEl = getRequiredElement("bulk") as HTMLDivElement;
const checkAll = getRequiredElement("checkAll") as HTMLInputElement;
const dlAllBtn = getRequiredElement("dlAllBtn") as HTMLButtonElement;
const bulkStatus = getRequiredElement("bulkStatus");
const clearBtn = getRequiredElement("clearBtn") as HTMLButtonElement;
const optionsBtn = getRequiredElement("optionsBtn") as HTMLButtonElement;

let entries: EntryRef[] = [];
// Tab shown by this popup: progress messages for other tabs are ignored
let shownTabId: number | null = null;

function formatSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return ` · ${(bytes / 1024).toFixed(0)} KB`;
  return ` · ${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function getActiveTabId(): Promise<number | null> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0]?.id ?? null;
}

function updateBulk(): void {
  const selectedCount = entries.filter((e) => e.check.checked).length;
  checkAll.checked = selectedCount > 0 && selectedCount === entries.length;
  checkAll.indeterminate = selectedCount > 0 && selectedCount < entries.length;
  dlAllBtn.textContent =
    selectedCount > 0 ? `Download (${selectedCount})` : `Download all (${entries.length})`;
}

async function render(): Promise<void> {
  const tabId = await getActiveTabId();
  if (tabId === null) {
    bulkEl.style.display = "none";
    listEl.innerHTML = '<div class="empty">No active tab.</div>';
    return;
  }

  shownTabId = tabId;
  const key = storageKeyForTab(tabId);
  const data = await chrome.storage.session.get(key);
  const raw: unknown = data[key];
  const items: AudioItem[] = Array.isArray(raw) ? (raw as AudioItem[]) : [];

  if (items.length === 0) {
    bulkEl.style.display = "none";
    listEl.innerHTML =
      '<div class="empty">No audio detected on this tab.<br><br>' +
      "Play a voice message on Facebook or Messenger: it will appear here automatically.<br><br>" +
      "If the extension was just installed or reloaded, <b>reload the Facebook tab first</b> (F5).</div>";
    return;
  }

  listEl.innerHTML = "";
  bulkEl.style.display = "flex";
  entries = [];
  const currentTabId = tabId;

  items.forEach((item, idx) => {
    const card = document.createElement("div");
    card.className = "item";

    const meta = document.createElement("div");
    meta.className = "meta";

    const origin = item.source === "page" ? (item.via === "mse" ? "video" : "page") : "network";
    const info = document.createElement("span");
    info.textContent = `#${items.length - idx} · ${item.time} · ${item.ext.toUpperCase()}${formatSize(item.size)} · ${origin}`;

    const status = document.createElement("div");
    status.className = "status";

    const audio = document.createElement("audio");
    audio.controls = true;
    audio.preload = "none";

    // Page items live inside the tab; fetch their data on demand
    let cachedUrl: string | null = item.source === "page" ? null : item.url;

    async function resolveUrl(): Promise<string> {
      if (cachedUrl) return cachedUrl;
      if (item.source !== "page") throw new Error("Missing URL");

      status.textContent = "Loading...";
      const req: GetDataMessage = { type: MSG_TYPE.GET_DATA, id: item.id };
      const res = await chrome.tabs
        .sendMessage<GetDataMessage, GetDataResponse | undefined>(currentTabId, req, {
          frameId: item.frameId,
        })
        .catch((err: unknown): GetDataResponse => ({
          error: err instanceof Error ? err.message : String(err),
        }));

      if (!res || res.error || !res.dataUrl) {
        status.textContent = `Error: ${res?.error ?? "no response"} — replay the voice message.`;
        throw new Error("no data");
      }

      status.textContent = "";
      cachedUrl = res.dataUrl;
      return cachedUrl;
    }

    const n = items.length - idx;

    // Done by the service worker: never pass a data: URL to chrome.downloads (0-byte
    // files above ~2 MB), and the popup may close while the download runs.
    async function download(): Promise<void> {
      status.textContent = "Downloading...";
      const msg: DownloadOneMessage = {
        type: MSG_TYPE.DOWNLOAD_ONE,
        tabId: currentTabId,
        target: { key: item.key, n },
      };
      const res = await chrome.runtime
        .sendMessage<DownloadOneMessage, DownloadOneResponse | undefined>(msg)
        .catch((err: unknown) => ({
          ok: false as const,
          error: err instanceof Error ? err.message : String(err),
        }));
      status.textContent = res?.ok
        ? ""
        : `Error: ${res?.error ?? "no response"} — replay the voice message.`;
    }

    const dlBtn = document.createElement("button");
    dlBtn.className = "dlBtn";
    dlBtn.textContent = "Download";
    dlBtn.addEventListener("click", () => {
      void download();
    });

    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "pick";
    check.addEventListener("change", updateBulk);

    const label = document.createElement("label");
    label.className = "pickLabel";
    label.appendChild(check);
    label.appendChild(info);
    entries.push({ check, key: item.key, n });

    meta.appendChild(label);
    meta.appendChild(dlBtn);
    card.appendChild(meta);

    if (cachedUrl) {
      audio.src = cachedUrl;
      card.appendChild(audio);
    } else {
      const playBtn = document.createElement("button");
      playBtn.className = "playBtn";
      playBtn.textContent = "▶ Load preview";
      playBtn.addEventListener("click", () => {
        void (async () => {
          const url = await resolveUrl().catch(() => null);
          if (!url) return;
          audio.src = url;
          playBtn.replaceWith(audio);
          audio.play().catch(() => {});
        })();
      });
      card.appendChild(playBtn);
    }

    card.appendChild(status);
    listEl.appendChild(card);
  });

  updateBulk();
}

checkAll.addEventListener("change", () => {
  entries.forEach((entry) => {
    entry.check.checked = checkAll.checked;
  });
  updateBulk();
});

dlAllBtn.addEventListener("click", () => {
  void (async () => {
    const picked = entries.filter((e) => e.check.checked);
    const targets = picked.length > 0 ? picked : entries;
    const tabId = await getActiveTabId();
    if (tabId === null) return;

    dlAllBtn.disabled = true;
    bulkStatus.textContent = "Starting...";
    const msg: BulkDownloadMessage = {
      type: MSG_TYPE.BULK_DOWNLOAD,
      tabId,
      targets: targets.map((e) => ({ key: e.key, n: e.n })),
    };
    chrome.runtime.sendMessage(msg).catch(() => {});
  })();
});

chrome.runtime.onMessage.addListener((msg: RuntimeMessage | undefined) => {
  if (msg?.type !== MSG_TYPE.BULK_PROGRESS || msg.tabId !== shownTabId) return;
  bulkStatus.textContent = msg.text;
  if (msg.done) dlAllBtn.disabled = false;
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync" || !(CONFIG_STORAGE_KEY in changes)) return;
  applyTheme(sanitizeConfig(changes[CONFIG_STORAGE_KEY].newValue).theme);
});

optionsBtn.addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});

clearBtn.addEventListener("click", () => {
  void (async () => {
    const tabId = await getActiveTabId();
    if (tabId === null) return;
    await chrome.storage.session.remove(storageKeyForTab(tabId));
    await chrome.action.setBadgeText({ tabId, text: "" });
    await render();
  })();
});

void loadConfig()
  .then((cfg) => {
    applyTheme(cfg.theme);
  })
  .catch(() => {});

void render();
