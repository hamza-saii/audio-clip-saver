// HTTP helpers for webRequest events. No chrome.* calls: unit-tested in Node.

/** The fields of chrome.webRequest.HttpHeader this module reads. */
export interface HttpHeaderLike {
  readonly name: string;
  readonly value?: string;
}

/** Value of the first header named `name` (case-insensitive, as in HTTP), or "" if absent. */
export function getHeader(headers: readonly HttpHeaderLike[] | undefined, name: string): string {
  if (!headers) return "";
  const lower = name.toLowerCase();
  const found = headers.find((h) => h.name.toLowerCase() === lower);
  return found?.value ?? "";
}

/**
 * URL of the whole resource behind a byte-range request: the query parameters
 * `rangeParams` that select the range are removed. They are removed only when ALL are
 * present (a range needs both its ends); a partial match is left alone.
 * Returns the URL serialized by `URL`, or `rawUrl` unchanged if it cannot be parsed.
 */
export function toWholeResourceUrl(rawUrl: string, rangeParams: readonly string[]): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }
  if (rangeParams.length > 0 && rangeParams.every((name) => parsed.searchParams.has(name))) {
    for (const name of rangeParams) parsed.searchParams.delete(name);
  }
  return parsed.toString();
}
