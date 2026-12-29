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
