// Regression tests for the "What's New & Roadmap" page data.
// Bug: the page showed a version written in roadmap.ts. release-please bumps
// package.json and the manifest, not that constant: the release pull request failed
// CI, and the page would have shown the wrong version. The page now reads the
// installed version, and each feature records the version that ships it.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  compareVersions,
  FEATURES,
  featuresByStatus,
  isVersion,
  type Feature,
} from "../src/shared/roadmap";

const pkgVersion = (JSON.parse(readFileSync("package.json", "utf8")) as { version: string })
  .version;

test("compareVersions compares numerically, not as text", () => {
  assert.ok(compareVersions("0.10.0", "0.9.9") > 0);
  assert.ok(compareVersions("1.0.0", "0.99.99") > 0);
  assert.equal(compareVersions("0.2.0", "0.2.0"), 0);
  assert.ok(compareVersions("0.1.9", "0.2.0") < 0);
  assert.throws(() => compareVersions("v1", "1.0.0"), /Invalid version/);
});

test("features are split by the installed version", () => {
  const features: Feature[] = [
    { since: "0.1.0", text: "old" },
    { since: "0.2.0", text: "current" },
    { since: "0.3.0", text: "next" },
  ];
  assert.deepEqual(featuresByStatus("0.2.0", features), {
    current: ["current"],
    shipped: ["old"],
    upcoming: ["next"],
  });
  // Before the release: the merged feature is upcoming, nothing is wrongly "new"
  assert.deepEqual(featuresByStatus("0.1.0", features), {
    current: ["old"],
    shipped: [],
    upcoming: ["current", "next"],
  });
});

test("every feature has a valid version, never more than one minor ahead of package.json", () => {
  for (const feature of FEATURES) {
    assert.ok(isVersion(feature.since), `invalid since: ${feature.text}`);
  }
  // A release bump (package.json) must leave the page coherent: the installed
  // version's features exist, and no feature claims a version skipped by mistake.
  assert.doesNotThrow(() => featuresByStatus(pkgVersion));
  const [major, minor] = pkgVersion.split(".").map(Number);
  const nextMinor = `${major}.${minor + 1}.0`;
  for (const feature of FEATURES) {
    assert.ok(
      compareVersions(feature.since, nextMinor) <= 0,
      `${feature.text}: since ${feature.since} is beyond the next release (${nextMinor})`
    );
  }
});
