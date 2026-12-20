// Popup & Side Panel UI: lists audio tracks detected on the active tab with
// filtering, duration display, saved badges, preview, and download actions.
// The side panel loads the same script from sidepanel.html (<body data-view="panel">).

import { applyTheme, loadConfig, sanitizeConfig } from "../shared/config";
import {
  CONFIG_STORAGE_KEY,
  MSG_TYPE,
  storageKeyForTab,
  WHATS_NEW_PATH,
} from "../shared/constants";
import { formatDuration, uniqueExtensions, type SourceFilter } from "../shared/format";
import type {
  AudioItem,
  DownloadOneMessage,
  DownloadOneResponse,
  GetDataMessage,
  GetDataResponse,
  RuntimeMessage,
} from "../shared/types";
import { ClipCardCache, type ClipCard, type ShownClip } from "./clip-cards";
import { buildBulkRequest, createSidePanelOpener, viewModeOf } from "./view";

interface DomClipCard extends ClipCard {
  readonly el: HTMLDivElement;
  readonly check: HTMLInputElement;
}

function getRequiredElement(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element: #${id}`);
  return el;
}

const listEl = getRequiredElement("list") as HTMLDivElement;
const noticeEl = getRequiredElement("notice") as HTMLDivElement;
const filtersEl = getRequiredElement("filters") as HTMLDivElement;
const extFilterEl = getRequiredElement("extFilter") as HTMLSelectElement;
const sourceFilterEl = getRequiredElement("sourceFilter") as HTMLSelectElement;
const bulkEl = getRequiredElement("bulk") as HTMLDivElement;
const checkAll = getRequiredElement("checkAll") as HTMLInputElement;
const dlAllBtn = getRequiredElement("dlAllBtn") as HTMLButtonElement;
const bulkStatus = getRequiredElement("bulkStatus");
const clearBtn = getRequiredElement("clearBtn") as HTMLButtonElement;
const optionsBtn = getRequiredElement("optionsBtn") as HTMLButtonElement;
const sidePanelBtn = getRequiredElement("sidePanelBtn") as HTMLButtonElement;
const whatsNewBtn = getRequiredElement("whatsNewBtn") as HTMLButtonElement;

const viewMode = viewModeOf(document.body.dataset.view);

let allItems: AudioItem[] = [];
let shown: ShownClip<DomClipCard>[] = [];
// Tab shown by this view: progress messages and storage changes for other tabs are ignored
let shownTabId: number | null = null;
// Window of this view, known before any click: chrome.sidePanel.open() needs it synchronously
let windowId: number | null = null;
const windowReady = chrome.windows
  .getCurrent()
  .then((win) => {
    windowId = win.id ?? null;
  })
  .catch(() => {});

function formatSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return ` · ${(bytes / 1024).toFixed(0)} KB`;
  return ` · ${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function showNotice(text: string): void {
  noticeEl.textContent = text;
  noticeEl.hidden = text === "";
}

async function getActiveTabId(): Promise<number | null> {
  await windowReady;
  const query: chrome.tabs.QueryInfo =
    windowId === null ? { active: true, currentWindow: true } : { active: true, windowId };
  const tabs = await chrome.tabs.query(query);
  return tabs[0]?.id ?? null;
}

function updateBulk(): void {
  const selectedCount = shown.filter((clip) => clip.card.check.checked).length;
  checkAll.checked = selectedCount > 0 && selectedCount === shown.length;
  checkAll.indeterminate = selectedCount > 0 && selectedCount < shown.length;
  dlAllBtn.textContent =
    selectedCount > 0 ? `Download (${selectedCount})` : `Download all (${shown.length})`;
}

function syncExtOptions(items: readonly AudioItem[]): void {
  const currentValue = extFilterEl.value;
  const exts = uniqueExtensions(items);
  const wanted = ["all", ...exts];
  const existing = Array.from(extFilterEl.options).map((opt) => opt.value);
  if (wanted.join("\n") === existing.join("\n")) return;

  extFilterEl.innerHTML = "";
  const allOption = document.createElement("option");
  allOption.value = "all";
  allOption.textContent = "All formats";
  extFilterEl.appendChild(allOption);

  for (const ext of exts) {
    const opt = document.createElement("option");
    opt.value = ext;
    opt.textContent = ext.toUpperCase();
    extFilterEl.appendChild(opt);
  }

  extFilterEl.value = exts.includes(currentValue) ? currentValue : "all";
}

function createCard(initialItem: AudioItem, initialN: number, tabId: number): DomClipCard {
  let item = initialItem;
  let n = initialN;
  let duration = "";

  const card = document.createElement("div");
  card.className = "item";

  const meta = document.createElement("div");
  meta.className = "meta";

  const info = document.createElement("span");

  function renderInfo(): void {
    const origin = item.source === "page" ? (item.via === "mse" ? "video" : "page") : "network";
    info.textContent =
      `#${n} · ${item.time} · ${item.ext.toUpperCase()}${formatSize(item.size)} · ${origin}` +
      (duration ? ` · ${duration}` : "");
    if (item.downloaded) {
      const badge = document.createElement("span");
      badge.className = "savedBadge";
      badge.textContent = "✓ Saved";
      info.appendChild(badge);
    }
  }

  const status = document.createElement("div");
  status.className = "status";

  const audio = document.createElement("audio");
  audio.controls = true;
  // Network clips have a URL: metadata (duration) loads once per card, which is
  // reused across list updates. Page clips get a src only when the preview is loaded.
  audio.preload = "metadata";
  audio.addEventListener("loadedmetadata", () => {
    duration = formatDuration(audio.duration);
    renderInfo();
  });

  // Page items live inside the tab; fetch their data on demand
  let cachedUrl: string | null = item.source === "page" ? null : item.url;

  async function resolveUrl(): Promise<string> {
    if (cachedUrl) return cachedUrl;
    if (item.source !== "page") throw new Error("Missing URL");

    status.textContent = "Loading...";
    const req: GetDataMessage = { type: MSG_TYPE.GET_DATA, id: item.id };
    const res = await chrome.tabs
      .sendMessage<GetDataMessage, GetDataResponse | undefined>(tabId, req, {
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

  // Done by the service worker: never pass a data: URL to chrome.downloads (0-byte
  // files above ~2 MB), and the popup may close while the download runs.
  // The "saved" flag comes back through chrome.storage.session (markDownloaded).
  async function download(): Promise<void> {
    status.textContent = "Downloading...";
    const msg: DownloadOneMessage = {
      type: MSG_TYPE.DOWNLOAD_ONE,
      tabId,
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
  renderInfo();

  return {
    el: card,
    check,
    update(nextItem, nextN) {
      if (nextItem === item && nextN === n) return;
      item = nextItem;
      n = nextN;
      renderInfo();
    },
  };
}

const cards = new ClipCardCache<DomClipCard>((item, n) => {
  if (shownTabId === null) throw new Error("No tab shown");
  return createCard(item, n, shownTabId);
});

function showMessage(html: string): void {
  const div = document.createElement("div");
  div.className = "empty";
  div.innerHTML = html;
  listEl.replaceChildren(div);
}

// Places the cards in order with as few DOM moves as possible: a playing <audio>
// that stays in the document keeps playing.
function mountCards(els: readonly HTMLElement[]): void {
  const wanted = new Set<Element>(els);
  for (const child of Array.from(listEl.children)) {
    if (!wanted.has(child)) child.remove();
  }
  els.forEach((el, idx) => {
    const at = listEl.children.item(idx);
    if (at !== el) listEl.insertBefore(el, at);
  });
}

function renderList(): void {
  if (shownTabId === null) return;

  if (allItems.length === 0) {
    cards.sync([], { ext: "all", source: "all" });
    shown = [];
    filtersEl.style.display = "none";
    bulkEl.style.display = "none";
    showMessage(
      "No audio detected on this tab.<br><br>" +
        "Play a voice message on Facebook or Messenger: it will appear here automatically.<br><br>" +
        "If the extension was just installed or reloaded, <b>reload the Facebook tab first</b> (F5)."
    );
    return;
  }

  filtersEl.style.display = "flex";
  syncExtOptions(allItems);

  // Numbers stay those of the full list, whatever the filter, so errors report the right #n
  shown = cards.sync(allItems, {
    ext: extFilterEl.value,
    source: sourceFilterEl.value as SourceFilter,
  });

  if (shown.length === 0) {
    bulkEl.style.display = "none";
    showMessage("No audio matches the selected filters.");
    return;
  }

  bulkEl.style.display = "flex";
  mountCards(shown.map((clip) => clip.card.el));
  updateBulk();
}

async function render(): Promise<void> {
  const tabId = await getActiveTabId();
  if (tabId !== shownTabId) {
    // Another tab: its clips, numbers and bulk progress are not this tab's
    cards.reset();
    shown = [];
    listEl.replaceChildren();
    bulkStatus.textContent = "";
    dlAllBtn.disabled = false;
  }

  if (tabId === null) {
    shownTabId = null;
    allItems = [];
    filtersEl.style.display = "none";
    bulkEl.style.display = "none";
    showMessage("No active tab.");
    return;
  }

  shownTabId = tabId;
  const key = storageKeyForTab(tabId);
  const data = await chrome.storage.session.get(key);
  if (shownTabId !== tabId) return; // switched again meanwhile
  const raw: unknown = data[key];
  allItems = Array.isArray(raw) ? (raw as AudioItem[]) : [];
  renderList();
}

extFilterEl.addEventListener("change", renderList);
sourceFilterEl.addEventListener("change", renderList);

checkAll.addEventListener("change", () => {
  for (const clip of shown) clip.card.check.checked = checkAll.checked;
  updateBulk();
});

dlAllBtn.addEventListener("click", () => {
  const msg = buildBulkRequest(
    shownTabId,
    shown.map((clip) => ({ key: clip.key, n: clip.n, picked: clip.card.check.checked }))
  );
  if (!msg) return;
  dlAllBtn.disabled = true;
  bulkStatus.textContent = "Starting...";
  chrome.runtime.sendMessage(msg).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg: RuntimeMessage | undefined) => {
  if (msg?.type !== MSG_TYPE.BULK_PROGRESS || msg.tabId !== shownTabId) return;
  bulkStatus.textContent = msg.text;
  // Saved badges arrive through chrome.storage.session (markDownloaded)
  if (msg.done) dlAllBtn.disabled = false;
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync" && CONFIG_STORAGE_KEY in changes) {
    applyTheme(sanitizeConfig(changes[CONFIG_STORAGE_KEY].newValue).theme);
    return;
  }
  if (areaName === "session" && shownTabId !== null) {
    const key = storageKeyForTab(shownTabId);
    if (key in changes) {
      const next: unknown = changes[key].newValue;
      allItems = Array.isArray(next) ? (next as AudioItem[]) : [];
      renderList();
    }
  }
});

// The side panel stays open across tab switches: follow the active tab of its window
chrome.tabs.onActivated.addListener((info) => {
  if (windowId !== null && info.windowId !== windowId) return;
  if (info.tabId === shownTabId) return;
  void render();
});

if (viewMode === "panel") {
  // Already in the side panel: window.close() would close the panel itself
  sidePanelBtn.hidden = true;
} else {
  sidePanelBtn.addEventListener(
    "click",
    createSidePanelOpener({
      getWindowId: () => windowId,
      open: (id) => chrome.sidePanel.open({ windowId: id }),
      onOpened: () => {
        window.close();
      },
      onError: showNotice,
    })
  );
}

whatsNewBtn.addEventListener("click", () => {
  void chrome.tabs.create({ url: chrome.runtime.getURL(WHATS_NEW_PATH) });
});

optionsBtn.addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});

clearBtn.addEventListener("click", () => {
  void (async () => {
    const tabId = shownTabId;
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
