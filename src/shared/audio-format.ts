// Audio formats known to the extension: MIME types and URL extensions mapped to the
// file extension a clip is saved with. One table, shared by the service worker
// (network responses) and the page hook (blobs, MSE), so both name files alike.

import { DEFAULT_AUDIO_EXTENSION, DEFAULT_AUDIO_MIME } from "./constants";

export const AUDIO_MIME_PREFIX = "audio/";

/** MIME types the extension produces when it identifies a format itself. */
export const AUDIO_MIME = {
  MP4: DEFAULT_AUDIO_MIME,
  MPEG: "audio/mpeg",
  OGG: "audio/ogg",
  WAV: "audio/wav",
} as const;

interface AudioFormat {
  /** Extension the file is saved with. */
  readonly ext: string;
  /** Substrings looked for in the MIME type, parameters excluded. */
  readonly mimeHints: readonly string[];
  /** Extensions that mark an audio file at the end of a URL path. */
  readonly urlExtensions: readonly string[];
}

/** Checked in order: the first format whose MIME hint or URL extension matches wins. */
const AUDIO_FORMATS: readonly AudioFormat[] = [
  { ext: "mp3", mimeHints: ["mpeg"], urlExtensions: ["mp3"] },
  // WebM is often video: its URL extension alone does not make a response audio
  { ext: "webm", mimeHints: ["webm"], urlExtensions: [] },
  { ext: "ogg", mimeHints: ["ogg", "opus"], urlExtensions: ["ogg", "opus"] },
  { ext: "wav", mimeHints: ["wav"], urlExtensions: ["wav"] },
  { ext: "aac", mimeHints: ["aac"], urlExtensions: ["aac"] },
  // Voice messages (audio/mp4) are AAC inside an MP4 container (.m4a): also the fallback
  { ext: DEFAULT_AUDIO_EXTENSION, mimeHints: [], urlExtensions: ["m4a"] },
];

// Built once: an audio extension right before the query string or the end of the URL
const AUDIO_URL_EXTENSION = new RegExp(
  String.raw`\.(${AUDIO_FORMATS.flatMap((f) => f.urlExtensions).join("|")})(?:\?|$)`,
  "i"
);

/** MIME type without its parameters, lowercased: "audio/webm;codecs=opus" -> "audio/webm". */
export function mimeEssence(mime: string): string {
  return (mime.split(";")[0] ?? "").trim().toLowerCase();
}

export function isAudioMime(mime: string): boolean {
  return mimeEssence(mime).startsWith(AUDIO_MIME_PREFIX);
}

/** Audio extension at the end of the URL path (lowercased), or "" if there is none. */
export function audioUrlExtension(url: string): string {
  return AUDIO_URL_EXTENSION.exec(url)?.[1]?.toLowerCase() ?? "";
}

/** File extension for a clip, from its MIME type and, when given, its URL. */
export function guessExtension(mime: string, url = ""): string {
  const essence = mimeEssence(mime);
  const urlExt = audioUrlExtension(url);
  const format = AUDIO_FORMATS.find(
    (f) =>
      f.mimeHints.some((hint) => essence.includes(hint)) ||
      (urlExt !== "" && f.urlExtensions.includes(urlExt))
  );
  return format?.ext ?? DEFAULT_AUDIO_EXTENSION;
}
