// The page served at https://www.messenger.com/fixture. Tests call its helpers through
// page.evaluate (the page's main world, where the extension's hook runs) to produce
// audio the three ways Messenger does: network clips, in-page blobs (decrypted voice
// messages) and MediaSource streams.

export const FIXTURE_PAGE = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Fixture chat</title></head>
  <body>
    <h1>Fixture chat</h1>
    <audio id="player"></audio>
    <script>
      // Deterministic bytes: the test computes the same digest to check the saved file
      function pseudoRandom(n, seed) {
        const out = new Uint8Array(n);
        let x = seed >>> 0 || 1;
        for (let i = 0; i < n; i++) {
          x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
          out[i] = x & 0xff;
        }
        return out;
      }

      // A WAV header (recognized from its first bytes) followed by size - 44 bytes
      function wavBytes(size, seed) {
        const bytes = pseudoRandom(size, seed);
        const v = new DataView(bytes.buffer);
        const w = (o, s) => { for (let i = 0; i < s.length; i++) bytes[o + i] = s.charCodeAt(i); };
        w(0, "RIFF"); v.setUint32(4, size - 8, true); w(8, "WAVE"); w(12, "fmt ");
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true);
        v.setUint16(34, 8, true); w(36, "data"); v.setUint32(40, size - 44, true);
        return bytes;
      }

      async function sha256(bytes) {
        const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
        return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
      }

      window.fixture = {
        // Network clip, fetched like Messenger's player does (status and size returned)
        async fetchClip(url) {
          const r = await fetch(url);
          return { status: r.status, size: (await r.arrayBuffer()).byteLength };
        },

        // Decrypted voice message: bytes turned into a blob: URL and played
        async blobClip(size, seed, type) {
          const bytes = wavBytes(size, seed);
          const url = URL.createObjectURL(new Blob([bytes], { type: type || "" }));
          document.getElementById("player").src = url;
          return sha256(bytes);
        },

        // Audio track of a video: segments appended to a MediaSource buffer
        async mseClip(mime, segmentSizes, seed) {
          const ms = new MediaSource();
          const player = document.getElementById("player");
          player.src = URL.createObjectURL(ms);
          await new Promise((resolve) => ms.addEventListener("sourceopen", resolve, { once: true }));
          const sb = ms.addSourceBuffer(mime);
          const all = [];
          for (const [i, size] of segmentSizes.entries()) {
            const bytes = pseudoRandom(size, seed + i);
            all.push(bytes);
            // Not real media: the decoder rejects it, but the hook has copied it by then
            try { sb.appendBuffer(bytes); } catch {}
            await new Promise((r) => setTimeout(r, 50));
          }
          const joined = new Uint8Array(all.reduce((n, b) => n + b.length, 0));
          let at = 0;
          for (const b of all) { joined.set(b, at); at += b.length; }
          return sha256(joined);
        },
      };
    </script>
  </body>
</html>
`;
