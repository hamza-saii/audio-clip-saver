// Offscreen document logic, isolated so it can be tested outside a browser.
// Receives the ZIP in base64 chunks, reassembles it as a Blob, and returns a blob: URL.

import { base64ToBytes } from "../shared/base64";
import type { OffscreenMessage, OffscreenResponse } from "../shared/types";

export function createOffscreenHandler() {
  const jobs = new Map<string, string[]>();

  return function handle(msg: OffscreenMessage): OffscreenResponse {
    switch (msg.type) {
      case "zipChunk": {
        const parts = jobs.get(msg.jobId) ?? [];
        parts[msg.index] = msg.chunk;
        jobs.set(msg.jobId, parts);
        return { ok: true };
      }
      case "zipFinish": {
        const parts = jobs.get(msg.jobId);
        jobs.delete(msg.jobId);
        if (!parts) return { ok: false, error: `unknown job: ${msg.jobId}` };
        for (let i = 0; i < parts.length; i++) {
          if (!(i in parts)) return { ok: false, error: `missing chunk ${i}` };
        }
        const blob = new Blob(
          parts.map((p) => base64ToBytes(p) as BlobPart),
          { type: msg.mime }
        );
        return { ok: true, url: URL.createObjectURL(blob) };
      }
      case "revoke":
        URL.revokeObjectURL(msg.url);
        return { ok: true };
    }
  };
}
