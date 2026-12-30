// DOM of one clip card in the popup / side panel: info line, preview, download.
// chrome.* calls are passed in as actions, by popup.ts.

import { errorMessage } from "../shared/errors";
import { clipInfoText, formatDuration } from "../shared/format";
import type {
  AudioItem,
  DownloadOneResponse,
  GetDataResponse,
  PageAudioItem,
} from "../shared/types";
import type { ClipCard } from "./clip-cards";

export interface ClipCardActions {
  /** Asks the tab for the data of a clip captured in the page. */
  loadPageData(item: PageAudioItem): Promise<GetDataResponse | undefined>;
  /** Asks the service worker to download the clip shown as #n. */
  download(item: AudioItem, n: number): Promise<DownloadOneResponse | undefined>;
  onPickChange(): void;
}

export interface DomClipCard extends ClipCard {
  readonly el: HTMLDivElement;
  readonly check: HTMLInputElement;
}

const REPLAY_HINT = "replay the voice message.";

function failureText(error: string | undefined): string {
  return `Error: ${error ?? "no response"} — ${REPLAY_HINT}`;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = ""
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  return el;
}

export function createClipCardView(
  initialItem: AudioItem,
  initialN: number,
  actions: ClipCardActions
): DomClipCard {
  let item = initialItem;
  let n = initialN;
  let duration = "";

  const card = element("div", "item");
  const meta = element("div", "meta");
  const info = element("span");
  const status = element("div", "status");

  function renderInfo(): void {
    info.textContent = clipInfoText(item, n, duration);
    if (item.downloaded) {
      const badge = element("span", "savedBadge");
      badge.textContent = "✓ Saved";
      info.appendChild(badge);
    }
  }

  const audio = element("audio");
  audio.controls = true;
  // Network clips have a URL: metadata (duration) loads once per card, which is
  // reused across list updates. Page clips get a src only when the preview is loaded.
  audio.preload = "metadata";
  audio.addEventListener("loadedmetadata", () => {
    duration = formatDuration(audio.duration);
    renderInfo();
  });

  // Page clips live inside the tab: their data is fetched on demand
  let cachedUrl: string | null = item.source === "net" ? item.url : null;

  async function resolveUrl(): Promise<string | null> {
    if (cachedUrl) return cachedUrl;
    if (item.source !== "page") return null;

    status.textContent = "Loading...";
    const res = await actions
      .loadPageData(item)
      .catch((err: unknown): GetDataResponse => ({ error: errorMessage(err) }));
    if (!res?.dataUrl) {
      status.textContent = failureText(res?.error);
      return null;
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
    const res = await actions
      .download(item, n)
      .catch((err: unknown): DownloadOneResponse => ({ ok: false, error: errorMessage(err) }));
    status.textContent = res?.ok ? "" : failureText(res?.error);
  }

  const dlBtn = element("button", "dlBtn");
  dlBtn.textContent = "Download";
  dlBtn.addEventListener("click", () => {
    void download();
  });

  const check = element("input", "pick");
  check.type = "checkbox";
  check.addEventListener("change", () => {
    actions.onPickChange();
  });

  const label = element("label", "pickLabel");
  label.append(check, info);
  meta.append(label, dlBtn);
  card.appendChild(meta);

  if (cachedUrl) {
    audio.src = cachedUrl;
    card.appendChild(audio);
  } else {
    const playBtn = element("button", "playBtn");
    playBtn.textContent = "▶ Load preview";
    playBtn.addEventListener("click", () => {
      void (async () => {
        const url = await resolveUrl();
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
