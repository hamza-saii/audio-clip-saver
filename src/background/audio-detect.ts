import { isExcludedUrl } from "../shared/config";
import { DEFAULT_AUDIO_EXTENSION, DEFAULT_EXCLUDED_URL_PATTERNS } from "../shared/constants";

export function getHeader(
  headers: chrome.webRequest.HttpHeader[] | undefined,
  name: string
): string {
  if (!headers) return "";
  const lower = name.toLowerCase();
  const found = headers.find((h) => h.name.toLowerCase() === lower);
  return found?.value ?? "";
}

export function isAudioResponse(
  url: string,
  contentType: string,
  excludedPatterns: readonly string[] = DEFAULT_EXCLUDED_URL_PATTERNS
): boolean {
  const ct = contentType.toLowerCase();
  const u = url.toLowerCase();

  // Exclude tiny UI sound effects (notification pop, etc.)
  if (isExcludedUrl(u, excludedPatterns)) {
    return false;
  }

  // 1. Explicit audio MIME header
  if (ct.startsWith("audio/")) {
    return true;
  }

  // 2. Messenger voice clips (often served by cdn.fbsbx.com as audio/mp4 or application/octet-stream)
  if (u.includes("audioclip") || u.includes("audio_clip")) {
    return true;
  }

  // 3. Explicit audio file extensions in the URL
  if (/\.(m4a|mp3|aac|ogg|opus|wav)(\?|$)/i.test(u)) {
    return true;
  }

  return false;
}

export function normalizeUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    // Strip only byte-range parameters from DASH segments for deduplication
    if (parsed.searchParams.has("bytestart") && parsed.searchParams.has("byteend")) {
      parsed.searchParams.delete("bytestart");
      parsed.searchParams.delete("byteend");
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function guessExtension(url: string, contentType: string): string {
  const ct = contentType.toLowerCase();
  if (ct.includes("mpeg") || /\.mp3(\?|$)/i.test(url)) return "mp3";
  if (ct.includes("ogg") || /\.ogg(\?|$)/i.test(url)) return "ogg";
  if (ct.includes("webm")) return "webm";
  if (ct.includes("wav") || /\.wav(\?|$)/i.test(url)) return "wav";
  if (ct.includes("aac") || /\.aac(\?|$)/i.test(url)) return "aac";
  // Voice messages (audio/mp4) are AAC inside an MP4 container (.m4a)
  return DEFAULT_AUDIO_EXTENSION;
}
