// Clips for the e2e tests: served by the fake CDN, or made by the fixture page
// (see fixture-page.ts). Each returns what the test needs to check the saved file.

import { createHash } from "node:crypto";
import type { Page } from "playwright";
import { randomBytes } from "../tests/helpers/zip-reader";
import type { Harness } from "./harness";

interface FixtureApi {
  fetchClip(url: string): Promise<{ status: number; size: number }>;
  blobClip(size: number, seed: number, type?: string): Promise<string>;
  mseClip(mime: string, segmentSizes: number[], seed: number): Promise<string>;
}

declare global {
  interface Window {
    fixture: FixtureApi;
  }
}

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Serves `size` deterministic bytes at `url` and returns the URL. */
export function serveClip(
  h: Harness,
  url: string,
  size: number,
  seed: number,
  contentType: string
): string {
  h.sites.setClip(url, { body: randomBytes(size, seed), contentType });
  return url;
}

/** The bytes `serveClip` serves for this size and seed. */
export function clipBytes(size: number, seed: number): Uint8Array {
  return randomBytes(size, seed);
}

/** The page fetches a clip, as Messenger's player does. */
export async function fetchClip(
  page: Page,
  url: string
): Promise<{ status: number; size: number }> {
  return page.evaluate((u) => window.fixture.fetchClip(u), url);
}

/** A decrypted voice message: a WAV blob made in the page. Returns its SHA-256. */
export async function blobClip(page: Page, size: number, seed: number, type = ""): Promise<string> {
  return page.evaluate(([s, sd, t]) => window.fixture.blobClip(s, sd, t), [
    size,
    seed,
    type,
  ] as const);
}

/** An audio stream appended to a MediaSource. Returns the SHA-256 of all its segments. */
export async function mseClip(
  page: Page,
  mime: string,
  segmentSizes: number[],
  seed: number
): Promise<string> {
  return page.evaluate(([m, sizes, sd]) => window.fixture.mseClip(m, sizes, sd), [
    mime,
    segmentSizes,
    seed,
  ] as const);
}
