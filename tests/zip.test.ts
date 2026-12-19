import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildZip, crc32 } from "../src/background/zip";
import { randomBytes, readZip } from "./helpers/zip-reader";

test("crc32 : valeur de référence", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("buildZip : contenu et noms préservés", () => {
  const files = [
    { name: "audio-clip-20261219090448-1.m4a", data: randomBytes(5000, 1) },
    { name: "audio-clip-20261219090448-2.m4a", data: randomBytes(1, 2) },
    { name: "vide.m4a", data: new Uint8Array(0) },
  ];
  const entries = readZip(buildZip(files));
  assert.deepEqual(
    entries.map((e) => e.name),
    files.map((f) => f.name)
  );
  entries.forEach((e, i) => assert.deepEqual(e.data, files[i].data));
});

const hasUnzip = spawnSync("unzip", ["-v"]).status === 0;
test("buildZip : archive validée par unzip -t", { skip: !hasUnzip && "unzip absent" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "fbas-zip-"));
  const path = join(dir, "t.zip");
  writeFileSync(path, buildZip([{ name: "a.m4a", data: randomBytes(3 * 1024 * 1024) }]));
  execFileSync("unzip", ["-tq", path]);
});
