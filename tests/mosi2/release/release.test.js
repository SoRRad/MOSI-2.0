import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { APPROVED_MODELS } from "../../../mosi2/models/approved-models.js";
import { APP_VERSION } from "../../../mosi2/assets/js/reporting/report.js";
import { PUBLIC_FILES } from "../../../scripts/mosi2/build.mjs";

const root = new URL("../../../", import.meta.url);
const walk = (dir) => readdirSync(new URL(dir, root), { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.split(`/${dir}`)[1].replace(/^\//, "")).sort();
const dist = (f) => readFileSync(new URL(`dist/${f}`, root));
const code = PUBLIC_FILES.filter((f) => /\.(js|html|css)$/.test(f)).map((f) => [f, dist(f).toString()]);

test("the build contains only allowlisted files", () => {
  assert.deepEqual(walk("dist"), [...PUBLIC_FILES, "release-manifest.json"].sort());
  assert.deepEqual(walk("mosi2"), [...PUBLIC_FILES].sort(), "an app file is missing from the allowlist");
});

test("the manifest matches the shipped files", () => {
  const m = JSON.parse(dist("release-manifest.json"));
  for (const f of PUBLIC_FILES) assert.equal(createHash("sha256").update(dist(f)).digest("hex"), m.files[f]);
  assert.equal(m.softwareVersion, JSON.parse(readFileSync(new URL("package.json", root))).version);
  assert.equal(m.softwareVersion, APP_VERSION);
  assert.equal(Object.values(m.equations).filter((e) => e.enabled).length, Object.keys(APPROVED_MODELS).length);
});

test("every enabled model has its reference fixture in the repository", () => {
  for (const [id, model] of Object.entries(APPROVED_MODELS)) {
    const fixture = new URL(`tests/mosi2/fixtures/${model.release.parityFixture}`, root);
    assert.ok(existsSync(fixture), `${id} has no reference fixture`);
  }
});

test("no storage, network, logging or dynamic-markup calls", () => {
  const banned = /localStorage|sessionStorage|indexedDB|document\.cookie|\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|serviceWorker|console\.|innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|pushState|replaceState|sourceMappingURL/;
  for (const [f, text] of code) assert.doesNotMatch(text, banned, f);
});

test("the only external address is Original MOSI", () => {
  for (const [f, text] of code) {
    for (const [url] of text.matchAll(/https?:\/\/[^"'\s)<]+/g)) assert.equal(url, "https://sorrad.github.io/MOSI-System/", f);
  }
});
