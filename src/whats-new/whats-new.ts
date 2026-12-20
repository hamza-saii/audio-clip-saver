// Built-in "What's New & Roadmap" page: shows latest release highlights,
// shipped features, and upcoming TODO items.

import { applyTheme, loadConfig, sanitizeConfig } from "../shared/config";
import { CONFIG_STORAGE_KEY } from "../shared/constants";
import { CURRENT_RELEASE, ROADMAP_GROUPS } from "../shared/roadmap";

function getEl(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element: #${id}`);
  return el;
}

function renderRelease(): void {
  const titleEl = getEl("releaseTitle");
  const badgeEl = getEl("releaseBadge");
  const metaEl = getEl("releaseMeta");
  const listEl = getEl("releaseHighlights");

  titleEl.textContent = `What's New in v${CURRENT_RELEASE.version}`;
  badgeEl.textContent = CURRENT_RELEASE.label;
  metaEl.textContent = `Released ${CURRENT_RELEASE.date}`;

  listEl.innerHTML = "";
  for (const highlight of CURRENT_RELEASE.highlights) {
    const li = document.createElement("li");
    li.textContent = highlight;
    listEl.appendChild(li);
  }
}

function renderRoadmap(): void {
  const container = getEl("roadmapContainer");
  container.innerHTML = "";

  for (const group of ROADMAP_GROUPS) {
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
    for (const item of group.items) {
      const li = document.createElement("li");
      li.textContent = item;
      list.appendChild(li);
    }
    card.appendChild(list);
    container.appendChild(card);
  }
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

renderRelease();
renderRoadmap();
