// Save / reset of the options page, with chrome.* and the DOM injected: unit-tested.

import { errorMessage } from "../shared/errors";
import type { ExtensionConfig } from "../shared/types";

export interface SettingsActionsDeps {
  /** Stores the settings and returns them as stored (sanitized). */
  save(config: ExtensionConfig): Promise<ExtensionConfig>;
  /** Shows stored settings in the form. */
  populate(config: ExtensionConfig): void;
  showStatus(text: string): void;
}

export function createSettingsActions(deps: SettingsActionsDeps) {
  // A failed save (sync quota, storage error) must be shown, never swallowed
  async function store(config: ExtensionConfig, doneText: string): Promise<void> {
    try {
      deps.populate(await deps.save(config));
      deps.showStatus(doneText);
    } catch (err) {
      deps.showStatus(`Could not save the settings: ${errorMessage(err)}`);
    }
  }

  return {
    save: (config: ExtensionConfig) => store(config, "Settings saved."),
    reset: (defaults: ExtensionConfig) => store(defaults, "Defaults restored."),
  };
}
