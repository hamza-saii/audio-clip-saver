// Built-in "What's New & Roadmap" page: features of the installed version, earlier
// and upcoming ones, and the planned roadmap. The version comes from the manifest
// (bumped by release-please), never from a constant that a release could forget.

import { applyTheme, loadConfig, sanitizeConfig } from "../shared/config";
import { CONFIG_STORAGE_KEY } from "../shared/constants";
import { featuresByStatus, PLANNED_GROUPS } from "../shared/roadmap";

const RELEASES_URL = "https://github.com/hamza-saii/audio-clip-saver/releases";

function getEl(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element: #${id}`);
  return el;
}

function fillList(listEl: HTMLElement, items: readonly string[]): void {
  listEl.replaceChildren(
    ...items.map((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      return li;
    })
  );
}

function renderGroup(
  container: HTMLElement,
  group: { id: string; title: string; badge: string; items: readonly string[] }
): void {
  if (group.items.length === 0) return;
  const card = document.createElement("section");
  card.className = "card";

  const header = document.createElement("div");
  header.className = "cardHeader";

  const heading = document.createElement("h2");
  heading.textContent = group.title;

  const badge = document.createElement("span");
  badge.className = `badge ${group.id}Badge`;
  badge.textContent = group.badge;

  header.appendChild(heading);
  header.appendChild(badge);
  card.appendChild(header);

  const list = document.createElement("ul");
  list.className = "featureList";
  fillList(list, group.items);
  card.appendChild(list);
  container.appendChild(card);
}

function render(): void {
  const version = chrome.runtime.getManifest().version;
  const { current, shipped, upcoming } = featuresByStatus(version);

  getEl("releaseTitle").textContent = `What's New in v${version}`;
  getEl("releaseBadge").textContent = "Installed";
  const notesLink = document.createElement("a");
  notesLink.href = RELEASES_URL;
  notesLink.target = "_blank";
  notesLink.rel = "noopener noreferrer";
  notesLink.textContent = "Full release notes on GitHub";
  getEl("releaseMeta").replaceChildren(notesLink);
  fillList(
    getEl("releaseHighlights"),
    current.length > 0 ? current : ["Fixes and improvements: see the release notes."]
  );

  const container = getEl("roadmapContainer");
  container.replaceChildren();
  renderGroup(container, {
    id: "unreleased",
    title: "Coming in the Next Release",
    badge: "Unreleased",
    items: upcoming,
  });
  renderGroup(container, {
    id: "shipped",
    title: "Already Available",
    badge: "Shipped",
    items: shipped,
  });
  for (const group of PLANNED_GROUPS) renderGroup(container, group);
}

getEl("openOptionsBtn").addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync" || !(CONFIG_STORAGE_KEY in changes)) return;
  applyTheme(sanitizeConfig(changes[CONFIG_STORAGE_KEY].newValue).theme);
});

void loadConfig()
  .then((cfg) => {
    applyTheme(cfg.theme);
  })
  .catch(() => {});

render();
