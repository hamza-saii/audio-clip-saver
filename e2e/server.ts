// Local stand-in for Messenger and its CDNs. The browser under test uses this server
// as its proxy, so pages and clips keep their real host names (www.messenger.com,
// cdn.fbsbx.com, x.fbcdn.net...): content scripts, host permissions and webRequest
// filters behave as on the real sites, and no request ever leaves the machine.
//
// Those hosts are HTTPS-only in Chrome (HSTS preload list), so the proxy answers
// CONNECT itself and serves TLS with a throwaway certificate made by openssl. Only the
// test browser accepts it (--ignore-certificate-errors, see harness.ts).

import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FIXTURE_PAGE } from "./fixture-page";

function throwawayCertificate(): { key: Buffer; cert: Buffer } {
  const dir = mkdtempSync(join(tmpdir(), "acs-e2e-cert-"));
  try {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-days",
        "1",
        "-subj",
        "/CN=e2e.test",
        "-keyout",
        join(dir, "key.pem"),
        "-out",
        join(dir, "cert.pem"),
      ],
      { stdio: "ignore" }
    );
    return { key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export interface Clip {
  body: Uint8Array;
  contentType: string;
  /** How to answer a request: normally, with an HTTP error, or never (timeout tests). */
  mode?: "ok" | "error" | "hang";
}

export interface FakeSites {
  /** Proxy address to give the browser. */
  proxy: string;
  /** Serves `body` at `url` (absolute, e.g. "https://cdn.fbsbx.com/v/audioclip-1.mp4"). */
  setClip(url: string, clip: Clip): void;
  /** Changes how an existing clip answers (e.g. fails at download time). */
  setMode(url: string, mode: NonNullable<Clip["mode"]>): void;
  /** Number of requests received for a URL (query string ignored). */
  hits(url: string): number;
  close(): Promise<void>;
}

function keyOf(url: URL): string {
  return `${url.protocol}//${url.host}${url.pathname}`;
}

export async function startFakeSites(): Promise<FakeSites> {
  const clips = new Map<string, Clip>();
  const hitCounts = new Map<string, number>();
  const hanging = new Set<ServerResponse>();

  function handle(req: IncomingMessage, res: ServerResponse): void {
    // Plain HTTP through a proxy has the absolute URL; inside a CONNECT tunnel, a path
    const scheme = "encrypted" in req.socket ? "https" : "http";
    const url = new URL(req.url ?? "/", `${scheme}://${req.headers.host ?? "localhost"}`);
    const key = keyOf(url);
    hitCounts.set(key, (hitCounts.get(key) ?? 0) + 1);
    // The page fetches clips from another host, as Messenger does from its CDN
    res.setHeader("access-control-allow-origin", "*");

    if (url.hostname === "www.messenger.com" && url.pathname === "/fixture") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(FIXTURE_PAGE);
      return;
    }

    const clip = clips.get(key);
    if (!clip) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
      return;
    }
    if (clip.mode === "hang") {
      hanging.add(res);
      res.on("close", () => hanging.delete(res));
      return;
    }
    if (clip.mode === "error") {
      res.writeHead(500, { "content-type": "text/plain" });
      res.end("server error");
      return;
    }
    res.writeHead(200, {
      "content-type": clip.contentType,
      "content-length": String(clip.body.byteLength),
    });
    res.end(clip.body);
  }

  const tls = createHttpsServer(throwawayCertificate(), handle);
  const server = createServer(handle);
  // HTTPS through the proxy: accept the tunnel, then speak TLS on it ourselves
  server.on("connect", (_req, socket) => {
    socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    tls.emit("connection", socket);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;

  return {
    proxy: `http://127.0.0.1:${String(port)}`,
    setClip(url, clip) {
      clips.set(keyOf(new URL(url)), clip);
    },
    setMode(url, mode) {
      const clip = clips.get(keyOf(new URL(url)));
      if (!clip) throw new Error(`No clip at ${url}`);
      clip.mode = mode;
    },
    hits(url) {
      return hitCounts.get(keyOf(new URL(url))) ?? 0;
    },
    async close() {
      for (const res of hanging) res.destroy();
      tls.closeAllConnections();
      tls.close();
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
}
