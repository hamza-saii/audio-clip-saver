import { isExcludedUrl } from "../shared/config";
import { DEFAULT_EXCLUDED_URL_PATTERNS, VOICE_CLIP_URL_HINTS } from "../shared/constants";
import { audioUrlExtension, isAudioMime } from "../shared/audio-format";

export function isAudioResponse(
  url: string,
  contentType: string,
  excludedPatterns: readonly string[] = DEFAULT_EXCLUDED_URL_PATTERNS
): boolean {
  const u = url.toLowerCase();

  // Exclude tiny UI sound effects (notification pop, etc.)
  if (isExcludedUrl(u, excludedPatterns)) return false;

  return (
    // 1. Explicit audio MIME header
    isAudioMime(contentType) ||
    // 2. Messenger voice clips (often served by cdn.fbsbx.com as audio/mp4 or application/octet-stream)
    VOICE_CLIP_URL_HINTS.some((hint) => u.includes(hint)) ||
    // 3. Explicit audio file extension in the URL
    audioUrlExtension(u) !== ""
  );
}
