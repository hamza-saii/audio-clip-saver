import assert from "node:assert/strict";
import { test } from "node:test";
import { createSettingsActions } from "../src/options/settings-actions";
import { DEFAULT_CONFIG, sanitizeConfig } from "../src/shared/config";
import type { ExtensionConfig } from "../src/shared/types";

function setup(save: (config: ExtensionConfig) => Promise<ExtensionConfig>) {
  const statuses: string[] = [];
  const populated: ExtensionConfig[] = [];
  const actions = createSettingsActions({
    save,
    populate: (config) => populated.push(config),
    showStatus: (text) => statuses.push(text),
  });
  return { actions, statuses, populated };
}

test("settings: a successful save shows the stored (sanitized) settings", async () => {
  const { actions, statuses, populated } = setup(async (config) => sanitizeConfig(config));
  await actions.save({ ...DEFAULT_CONFIG, maxItemsPerTab: 9999 });
  assert.equal(populated[0].maxItemsPerTab, 200);
  assert.deepEqual(statuses, ["Settings saved."]);
});

test("settings: a failed save is reported, not swallowed", async () => {
  // Regression: the rejection was unhandled and the page showed nothing
  const { actions, statuses, populated } = setup(() =>
    Promise.reject(new Error("QUOTA_BYTES_PER_ITEM quota exceeded"))
  );
  await actions.save(DEFAULT_CONFIG);
  await actions.reset(DEFAULT_CONFIG);
  assert.equal(populated.length, 0, "the form keeps what the user typed");
  assert.deepEqual(statuses, [
    "Could not save the settings: QUOTA_BYTES_PER_ITEM quota exceeded",
    "Could not save the settings: QUOTA_BYTES_PER_ITEM quota exceeded",
  ]);
});

test("settings: reset stores the defaults", async () => {
  const stored: ExtensionConfig[] = [];
  const { actions, statuses } = setup(async (config) => {
    stored.push(config);
    return config;
  });
  await actions.reset(DEFAULT_CONFIG);
  assert.deepEqual(stored, [DEFAULT_CONFIG]);
  assert.deepEqual(statuses, ["Defaults restored."]);
});
