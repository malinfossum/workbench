import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  loadManifest, assertWithinRoot, planCopy,
  readCanonicalVersion, anchorRel, readRecordedVersion, writeVersionHeader,
  extract,
} from "./extract.mjs";
import { readFileSync, readdirSync, existsSync as exists } from "node:fs";
import { createHash } from "node:crypto";

function fixtureLib() {
  const dir = mkdtempSync(join(tmpdir(), "wb-lib-"));
  mkdirSync(join(dir, "tokens"));
  writeFileSync(join(dir, "tokens", "index.css"), "/* tokens */");
  mkdirSync(join(dir, "gallery"));
  writeFileSync(join(dir, "gallery", "index.html"), "<x>");
  writeFileSync(join(dir, "VERSION"), "1.3.0\n");
  writeFileSync(join(dir, "extract.json"), JSON.stringify({
    versionFile: "VERSION", include: ["tokens", "gallery"], exclude: ["gallery"],
  }));
  return dir;
}

test("loadManifest reads a valid manifest", () => {
  const dir = fixtureLib();
  const m = loadManifest(dir);
  assert.equal(m.versionFile, "VERSION");
  assert.deepEqual(m.include, ["tokens", "gallery"]);
  rmSync(dir, { recursive: true, force: true });
});

test("loadManifest throws when manifest is missing", () => {
  const dir = mkdtempSync(join(tmpdir(), "wb-nom-"));
  assert.throws(() => loadManifest(dir), /No extract\.json/);
  rmSync(dir, { recursive: true, force: true });
});

test("loadManifest rejects dangerous keys", () => {
  const dir = mkdtempSync(join(tmpdir(), "wb-proto-"));
  writeFileSync(join(dir, "extract.json"), '{"__proto__":{"x":1},"include":["a"]}');
  assert.throws(() => loadManifest(dir), /dangerous key/);
  rmSync(dir, { recursive: true, force: true });
});

test("assertWithinRoot rejects escapes", () => {
  assert.throws(() => assertWithinRoot("/a/b", "../../etc"), /escapes/);
  assert.equal(assertWithinRoot("/a/b", "tokens").endsWith("tokens"), true);
});

test("planCopy includes tokens and the version file, excludes gallery", () => {
  const dir = fixtureLib();
  const files = planCopy(dir, loadManifest(dir));
  assert.deepEqual(files, ["tokens/index.css", "VERSION"]);
  rmSync(dir, { recursive: true, force: true });
});

// Build a fixture workbench with libraries/design-system + a fresh target dir.
function fixtureWorkbench() {
  const root = mkdtempSync(join(tmpdir(), "wb-root-"));
  const lib = join(root, "libraries", "design-system");
  mkdirSync(join(lib, "tokens"), { recursive: true });
  writeFileSync(join(lib, "tokens", "index.css"), "/* tokens */\n.t{}");
  mkdirSync(join(lib, "gallery"), { recursive: true });
  writeFileSync(join(lib, "gallery", "index.html"), "<x>");
  writeFileSync(join(lib, "VERSION"), "1.3.0\n");
  writeFileSync(join(lib, "extract.json"), JSON.stringify({
    versionFile: "VERSION", include: ["tokens", "gallery"], exclude: ["gallery"],
  }));
  const target = mkdtempSync(join(tmpdir(), "wb-consumer-"));
  return { root, target };
}

test("extract copies lean parts and records version, excludes gallery", () => {
  const { root, target } = fixtureWorkbench();
  const r = extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target });
  assert.equal(r.status, "copied-fresh");
  assert.ok(exists(join(target, "design-system", "tokens", "index.css")));
  assert.ok(!exists(join(target, "design-system", "gallery")));
  assert.equal(r.canonical, "1.3.0");
  rmSync(root, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true });
});

test("extract copies the VERSION file so the consumer tree is self-describing", () => {
  const { root, target } = fixtureWorkbench();
  const r = extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target });
  const copied = join(target, "design-system", "VERSION");
  assert.ok(exists(copied), "VERSION should be copied into the consumer");
  assert.equal(readFileSync(copied, "utf8").trim(), "1.3.0");
  assert.ok(r.files.includes("VERSION"), "planCopy should list the version file");
  rmSync(root, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true });
});

test("second run is a noop when up to date", () => {
  const { root, target } = fixtureWorkbench();
  extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target });
  const r = extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target });
  assert.equal(r.status, "noop");
  rmSync(root, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true });
});

test("--check reports stale when target is behind", () => {
  const { root, target } = fixtureWorkbench();
  extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target });
  writeFileSync(join(root, "libraries", "design-system", "VERSION"), "1.4.0\n");
  const r = extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target, check: true });
  assert.equal(r.status, "stale");
  rmSync(root, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true });
});

test("--check reports drifted when contents differ within the same version", () => {
  const { root, target } = fixtureWorkbench();
  extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target });
  writeFileSync(join(target, "design-system", "tokens", "index.css"), "/* workbench-lib: design-system v1.3.0 — x */\n.DRIFT{}");
  const r = extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target, check: true });
  assert.equal(r.status, "drifted");
  assert.deepEqual(r.conflicts, ["tokens/index.css"]);
  rmSync(root, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true });
});

test("--check reports current when contents match", () => {
  const { root, target } = fixtureWorkbench();
  extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target });
  const r = extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target, check: true });
  assert.equal(r.status, "current");
  rmSync(root, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true });
});

test("halts on a locally-modified up-to-date copy, --force overrides", () => {
  const { root, target } = fixtureWorkbench();
  extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target });
  writeFileSync(join(target, "design-system", "tokens", "index.css"), "/* workbench-lib: design-system v1.3.0 — x */\n.HAND_EDIT{}");
  const halted = extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target });
  assert.equal(halted.status, "halted-modified");
  assert.ok(halted.conflicts.length >= 1);
  const forced = extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target, force: true });
  assert.equal(forced.status, "synced");
  rmSync(root, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true });
});

test("a same-version run restores a deleted file and still halts on a local edit", () => {
  const { root, target } = fixtureWorkbench();
  writeFileSync(join(root, "libraries", "design-system", "tokens", "colors.css"), ".c{}");
  extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target });
  const deleted = join(target, "design-system", "tokens", "colors.css");
  rmSync(deleted);

  const r = extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target });
  assert.equal(r.status, "restored");
  assert.deepEqual(r.files, ["tokens/colors.css"]);
  assert.equal(readFileSync(deleted, "utf8"), ".c{}");

  // A local edit next to a missing file halts the whole run: nothing is written.
  rmSync(deleted);
  writeFileSync(join(target, "design-system", "tokens", "index.css"), "/* workbench-lib: design-system v1.3.0 — x */\n.HAND_EDIT{}");
  const halted = extract({ libraryName: "design-system", workbenchRoot: root, targetDir: target });
  assert.equal(halted.status, "halted-modified");
  assert.ok(!exists(deleted), "a halted run must not restore anything");
  rmSync(root, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true });
});

test("unknown library is a hard error", () => {
  const { root, target } = fixtureWorkbench();
  assert.throws(() => extract({ libraryName: "nope", workbenchRoot: root, targetDir: target }), /Unknown library/);
  rmSync(root, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true });
});

test("readCanonicalVersion trims the VERSION file", () => {
  const dir = fixtureLib();
  assert.equal(readCanonicalVersion(dir, loadManifest(dir)), "1.3.0");
  rmSync(dir, { recursive: true, force: true });
});

test("version header round-trips through the anchor CSS", () => {
  const target = mkdtempSync(join(tmpdir(), "wb-tgt-"));
  mkdirSync(join(target, "tokens"));
  writeFileSync(join(target, "tokens", "index.css"), "/* tokens */\n.a{}");
  const anchor = "tokens/index.css";
  assert.equal(readRecordedVersion(target, anchor), null);
  writeVersionHeader(target, anchor, "design-system", "1.3.0");
  assert.equal(readRecordedVersion(target, anchor), "1.3.0");
  // original content preserved below the header
  assert.match(readFileSync(join(target, "tokens", "index.css"), "utf8"), /\.a\{\}/);
  // re-writing replaces, does not stack, the header
  writeVersionHeader(target, anchor, "design-system", "1.4.0");
  const lines = readFileSync(join(target, "tokens", "index.css"), "utf8").split("\n");
  assert.equal(lines.filter((l) => l.includes("workbench-lib")).length, 1);
  assert.equal(readRecordedVersion(target, anchor), "1.4.0");
  // copies extracted before the comma stamp still carry the em dash form
  writeFileSync(join(target, "tokens", "index.css"), "/* workbench-lib: design-system v1.2.0 — extracted; edit in the workbench, not here */\n.a{}");
  assert.equal(readRecordedVersion(target, anchor), "1.2.0");
  rmSync(target, { recursive: true, force: true });
});

// A JS library has no index.css to stamp — its manifest names the anchor.
function fixtureJsLibrary() {
  const root = mkdtempSync(join(tmpdir(), "wb-jsroot-"));
  const lib = join(root, "libraries", "i18n");
  mkdirSync(lib, { recursive: true });
  writeFileSync(join(lib, "index.js"), "export const x = 1\n");
  writeFileSync(join(lib, "VERSION"), "1.0.0\n");
  writeFileSync(join(lib, "extract.json"), JSON.stringify({
    versionFile: "VERSION", include: ["index.js"], anchor: "index.js",
  }));
  const target = mkdtempSync(join(tmpdir(), "wb-jsconsumer-"));
  return { root, target };
}

test("anchorRel honours a manifest anchor and defaults to <include[0]>/index.css", () => {
  assert.equal(anchorRel({ include: ["index.js"], anchor: "index.js" }), "index.js");
  assert.equal(anchorRel({ include: ["tokens"], anchor: null }), "tokens/index.css");
});

test("extract stamps a JS library through its manifest anchor and stays in sync", () => {
  const { root, target } = fixtureJsLibrary();
  const first = extract({ libraryName: "i18n", workbenchRoot: root, targetDir: target });
  assert.equal(first.status, "copied-fresh");
  const copied = readFileSync(join(target, "i18n", "index.js"), "utf8");
  assert.match(copied, /^\/\* workbench-lib: i18n v1\.0\.0, extracted; /);
  assert.match(copied, /export const x = 1/);
  const check = extract({ libraryName: "i18n", workbenchRoot: root, targetDir: target, check: true });
  assert.equal(check.status, "current");
  rmSync(root, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true });
});

test("extract refuses a manifest anchor that escapes the library", () => {
  const { root, target } = fixtureJsLibrary();
  writeFileSync(join(root, "libraries", "i18n", "extract.json"), JSON.stringify({
    versionFile: "VERSION", include: ["index.js"], anchor: "../escape.js",
  }));
  assert.throws(() => extract({ libraryName: "i18n", workbenchRoot: root, targetDir: target }), /escapes/);
  rmSync(root, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true });
});

// ---- Upgrade guard: the hash record (extract-lock.json) ----

const DS = "design-system";
const LOCK = "extract-lock.json";
const sha = (text) => "sha256-" + createHash("sha256").update(text).digest("hex");

function upgradeFixture() {
  const { root, target } = fixtureWorkbench();
  const lib = join(root, "libraries", DS);
  writeFileSync(join(lib, "tokens", "colors.css"), ".c{color:red}");
  extract({ libraryName: DS, workbenchRoot: root, targetDir: target });
  const bump = () => {
    writeFileSync(join(lib, "VERSION"), "1.4.0\n");
    writeFileSync(join(lib, "tokens", "colors.css"), ".c{color:blue}");
  };
  const copy = (...parts) => join(target, DS, ...parts);
  const run = (opts = {}) => extract({ libraryName: DS, workbenchRoot: root, targetDir: target, ...opts });
  const lock = () => JSON.parse(readFileSync(copy(LOCK), "utf8"));
  const cleanup = () => { rmSync(root, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true }); };
  return { lib, bump, copy, run, lock, cleanup };
}

test("a fresh extract writes a hash record with posix keys and the version", () => {
  const { copy, lock, cleanup } = upgradeFixture();
  const record = lock();
  assert.equal(record.library, DS);
  assert.equal(record.version, "1.3.0");
  assert.deepEqual(Object.keys(record.files), ["VERSION", "tokens/colors.css", "tokens/index.css"]);
  for (const hash of Object.values(record.files)) assert.match(hash, /^sha256-[0-9a-f]{64}$/);
  cleanup();
});

test("an upgrade over an untouched copy syncs and records the new version", () => {
  const { bump, copy, run, lock, cleanup } = upgradeFixture();
  bump();
  const r = run();
  assert.equal(r.status, "synced");
  assert.equal(readFileSync(copy("tokens", "colors.css"), "utf8"), ".c{color:blue}");
  assert.equal(lock().version, "1.4.0");
  cleanup();
});

test("an upgrade halts on a local edit and writes nothing; --force overrides", () => {
  const { bump, copy, run, lock, cleanup } = upgradeFixture();
  writeFileSync(copy("tokens", "colors.css"), ".c{color:hotpink}");
  const lockBefore = readFileSync(copy(LOCK), "utf8");
  bump();
  const halted = run();
  assert.equal(halted.status, "halted-modified");
  assert.deepEqual(halted.conflicts, ["tokens/colors.css"]);
  assert.equal(readFileSync(copy("tokens", "colors.css"), "utf8"), ".c{color:hotpink}");
  assert.equal(readFileSync(copy(LOCK), "utf8"), lockBefore, "a halted run must not touch the record");
  assert.match(readFileSync(copy("tokens", "index.css"), "utf8"), /v1\.3\.0/);

  const forced = run({ force: true });
  assert.equal(forced.status, "synced");
  assert.equal(readFileSync(copy("tokens", "colors.css"), "utf8"), ".c{color:blue}");
  assert.equal(lock().version, "1.4.0");
  cleanup();
});

test("an upgrade halts on an edit to the anchor below its version header", () => {
  const { bump, copy, run, cleanup } = upgradeFixture();
  const anchor = copy("tokens", "index.css");
  writeFileSync(anchor, readFileSync(anchor, "utf8") + "\n.HAND_EDIT{}");
  bump();
  const r = run();
  assert.equal(r.status, "halted-modified");
  assert.deepEqual(r.conflicts, ["tokens/index.css"]);
  cleanup();
});

test("an upgrade passes when the local edit already matches the new version", () => {
  const { bump, copy, run, cleanup } = upgradeFixture();
  writeFileSync(copy("tokens", "colors.css"), ".c{color:blue}");
  bump();
  assert.equal(run().status, "synced");
  cleanup();
});

test("an upgrade puts a deleted file back without halting", () => {
  const { bump, copy, run, cleanup } = upgradeFixture();
  rmSync(copy("tokens", "colors.css"));
  bump();
  assert.equal(run().status, "synced");
  assert.equal(readFileSync(copy("tokens", "colors.css"), "utf8"), ".c{color:blue}");
  cleanup();
});

test("an upgrade keeps an edited file the new version no longer ships, and reports it", () => {
  const { lib, bump, copy, run, lock, cleanup } = upgradeFixture();
  writeFileSync(copy("tokens", "colors.css"), ".c{color:hotpink}");
  bump();
  rmSync(join(lib, "tokens", "colors.css"));
  const r = run();
  assert.equal(r.status, "synced");
  assert.deepEqual(r.kept, ["tokens/colors.css"]);
  assert.deepEqual(r.removed, []);
  assert.equal(readFileSync(copy("tokens", "colors.css"), "utf8"), ".c{color:hotpink}", "extract never deletes or overwrites it");
  assert.ok(Object.hasOwn(lock().files, "tokens/colors.css"), "the record carries it");
  assert.equal(run().status, "noop");
  writeFileSync(join(lib, "VERSION"), "1.5.0\n");
  assert.deepEqual(run().kept, ["tokens/colors.css"], "the next upgrade lists it again");
  cleanup();
});

test("a same-version run removes a file the library dropped without a version bump", () => {
  const { lib, copy, run, lock, cleanup } = upgradeFixture();
  writeFileSync(join(lib, "tokens", "legacy.css"), ".l{}");
  run();
  rmSync(join(lib, "tokens", "legacy.css"));
  const r = run();
  assert.equal(r.status, "synced");
  assert.deepEqual(r.removed, ["tokens/legacy.css"]);
  assert.ok(!exists(copy("tokens", "legacy.css")));
  assert.ok(!Object.hasOwn(lock().files, "tokens/legacy.css"));
  assert.equal(run().status, "noop");
  cleanup();
});

test("a forced upgrade stops before removing anything when an edited path is in the way", () => {
  const { lib, bump, copy, run, cleanup } = upgradeFixture();
  writeFileSync(join(lib, "tokens", "palettes"), ".p{}");
  writeFileSync(join(lib, "tokens", "legacy.css"), ".l{}");
  run();
  writeFileSync(copy("tokens", "palettes"), ".p{color:hotpink}");
  bump();
  rmSync(join(lib, "tokens", "palettes"));
  rmSync(join(lib, "tokens", "legacy.css"));
  mkdirSync(join(lib, "tokens", "palettes"));
  writeFileSync(join(lib, "tokens", "palettes", "ocean.css"), ".o{}");
  const r = run({ force: true });
  assert.equal(r.status, "halted-blocked");
  assert.deepEqual(r.conflicts, ["tokens/palettes"]);
  assert.ok(exists(copy("tokens", "legacy.css")), "nothing is removed");
  assert.match(readFileSync(copy("tokens", "index.css"), "utf8"), /v1\.3\.0/, "nothing is written");
  cleanup();
});

test("an upgrade removes an untouched file the new version no longer ships, and its emptied folder", () => {
  const { lib, bump, copy, run, lock, cleanup } = upgradeFixture();
  mkdirSync(join(lib, "tokens", "old"));
  writeFileSync(join(lib, "tokens", "old", "legacy.css"), ".l{}");
  assert.equal(run().status, "restored"); // same version: copies it in and records it
  bump();
  rmSync(join(lib, "tokens", "old"), { recursive: true });
  const r = run();
  assert.equal(r.status, "synced");
  assert.deepEqual(r.removed, ["tokens/old/legacy.css"]);
  assert.deepEqual(r.kept, []);
  assert.ok(!exists(copy("tokens", "old")), "the emptied folder goes too");
  assert.ok(exists(copy("tokens", "colors.css")));
  assert.ok(!Object.hasOwn(lock().files, "tokens/old/legacy.css"));
  cleanup();
});

test("an upgrade leaves a hand-made file outside the record alone", () => {
  const { bump, copy, run, cleanup } = upgradeFixture();
  writeFileSync(copy("tokens", "mine.css"), ".mine{}");
  bump();
  const r = run();
  assert.equal(r.status, "synced");
  assert.deepEqual(r.removed, []);
  assert.deepEqual(r.kept, []);
  assert.equal(readFileSync(copy("tokens", "mine.css"), "utf8"), ".mine{}");
  cleanup();
});

test("a forced upgrade without a record removes nothing", () => {
  const { lib, bump, copy, run, cleanup } = upgradeFixture();
  writeFileSync(join(lib, "tokens", "legacy.css"), ".l{}");
  run(); // same version: copies it in and records it
  rmSync(copy(LOCK));
  bump();
  rmSync(join(lib, "tokens", "legacy.css"));
  const r = run({ force: true });
  assert.equal(r.status, "synced");
  assert.deepEqual(r.removed, []);
  assert.ok(exists(copy("tokens", "legacy.css")));
  cleanup();
});

test("a record key that leaves the copy is never removed, even with a matching hash", () => {
  const { bump, copy, run, lock, cleanup } = upgradeFixture();
  const planted = join(copy(), "..", "planted.css");
  writeFileSync(planted, ".p{}");
  const record = lock();
  record.files["../planted.css"] = sha(".p{}");
  record.files["tokens/../tokens/colors.css"] = record.files["tokens/colors.css"];
  writeFileSync(copy(LOCK), JSON.stringify(record));
  bump();
  const r = run();
  assert.equal(r.status, "synced");
  assert.deepEqual(r.removed, []);
  assert.ok(exists(planted));
  cleanup();
});

test("a case-only rename halts, even with --force, until it is renamed by hand", () => {
  const { lib, bump, copy, run, lock, cleanup } = upgradeFixture();
  bump();
  rmSync(join(lib, "tokens", "colors.css"));
  writeFileSync(join(lib, "tokens", "Colors.css"), ".c{color:blue}");
  for (const force of [false, true]) {
    const r = run({ force });
    assert.equal(r.status, "halted-renamed");
    assert.deepEqual(r.conflicts, ["tokens/colors.css → tokens/Colors.css"]);
  }
  assert.match(readFileSync(copy("tokens", "index.css"), "utf8"), /v1\.3\.0/, "nothing is written");
  renameSync(copy("tokens", "colors.css"), copy("tokens", "Colors.css"));
  const r = run();
  assert.equal(r.status, "synced");
  assert.deepEqual(r.removed, []);
  assert.deepEqual(r.kept, []);
  assert.deepEqual(readdirSync(copy("tokens")).filter((n) => n.toLowerCase() === "colors.css"), ["Colors.css"]);
  assert.equal(readFileSync(copy("tokens", "Colors.css"), "utf8"), ".c{color:blue}");
  assert.ok(Object.hasOwn(lock().files, "tokens/Colors.css") && !Object.hasOwn(lock().files, "tokens/colors.css"));
  cleanup();
});

test("a case-only rename of a folder halts too", () => {
  const { lib, bump, copy, run, cleanup } = upgradeFixture();
  writeFileSync(copy("tokens", "colors.css"), ".c{color:hotpink}");
  bump();
  renameSync(join(lib, "tokens"), join(lib, "Tokens"));
  writeFileSync(join(lib, "extract.json"), JSON.stringify({ versionFile: "VERSION", include: ["Tokens"] }));
  const r = run();
  assert.equal(r.status, "halted-renamed");
  assert.deepEqual(r.conflicts, ["tokens → Tokens"]);
  cleanup();
});

test("a hand rename of an edited file still halts on the edit", () => {
  const { lib, bump, copy, run, cleanup } = upgradeFixture();
  writeFileSync(copy("tokens", "colors.css"), ".c{color:hotpink}");
  bump();
  rmSync(join(lib, "tokens", "colors.css"));
  writeFileSync(join(lib, "tokens", "Colors.css"), ".c{color:blue}");
  renameSync(copy("tokens", "colors.css"), copy("tokens", "Colors.css"));
  const edited = run();
  assert.equal(edited.status, "halted-modified");
  assert.deepEqual(edited.conflicts, ["tokens/Colors.css"]);
  cleanup();
});

test("a folder renamed by hand after the halt syncs with nothing removed or kept", () => {
  const { lib, bump, copy, run, lock, cleanup } = upgradeFixture();
  bump();
  renameSync(join(lib, "tokens"), join(lib, "Tokens"));
  writeFileSync(join(lib, "extract.json"), JSON.stringify({ versionFile: "VERSION", include: ["Tokens"] }));
  assert.equal(run().status, "halted-renamed");
  renameSync(copy("tokens"), copy("Tokens"));
  const r = run();
  assert.equal(r.status, "synced");
  assert.deepEqual(r.removed, []);
  assert.deepEqual(r.kept, []);
  assert.deepEqual(readdirSync(copy()).filter((n) => n.toLowerCase() === "tokens"), ["Tokens"]);
  assert.match(readFileSync(copy("Tokens", "index.css"), "utf8"), /v1\.4\.0/);
  assert.deepEqual(Object.keys(lock().files), ["Tokens/colors.css", "Tokens/index.css", "VERSION"]);
  cleanup();
});

test("an upgrade turns an untouched file into the folder the new version ships", () => {
  const { lib, bump, copy, run, cleanup } = upgradeFixture();
  writeFileSync(join(lib, "tokens", "palettes"), ".p{}");
  run(); // same version: copies it in and records it
  bump();
  rmSync(join(lib, "tokens", "palettes"));
  mkdirSync(join(lib, "tokens", "palettes"));
  writeFileSync(join(lib, "tokens", "palettes", "ocean.css"), ".o{}");
  const r = run();
  assert.equal(r.status, "synced");
  assert.deepEqual(r.removed, ["tokens/palettes"]);
  assert.equal(readFileSync(copy("tokens", "palettes", "ocean.css"), "utf8"), ".o{}");
  cleanup();
});

test("an upgrade turns an untouched folder into the file the new version ships", () => {
  const { lib, bump, copy, run, cleanup } = upgradeFixture();
  mkdirSync(join(lib, "tokens", "palettes", "deep"), { recursive: true });
  writeFileSync(join(lib, "tokens", "palettes", "ocean.css"), ".o{}");
  writeFileSync(join(lib, "tokens", "palettes", "deep", "abyss.css"), ".a{}");
  run();
  bump();
  rmSync(join(lib, "tokens", "palettes"), { recursive: true });
  writeFileSync(join(lib, "tokens", "palettes"), ".p{}");
  const r = run();
  assert.equal(r.status, "synced");
  assert.deepEqual(r.removed, ["tokens/palettes/deep/abyss.css", "tokens/palettes/ocean.css"]);
  assert.equal(readFileSync(copy("tokens", "palettes"), "utf8"), ".p{}");
  cleanup();
});

test("a folder in the way still halts when it holds an edit, a hand-made file or an empty folder", () => {
  for (const spoil of [
    (copy) => writeFileSync(copy("tokens", "palettes", "ocean.css"), ".o{color:hotpink}"),
    (copy) => writeFileSync(copy("tokens", "palettes", "mine.css"), ".mine{}"),
    (copy) => mkdirSync(copy("tokens", "palettes", "empty")),
  ]) {
    const { lib, bump, copy, run, cleanup } = upgradeFixture();
    mkdirSync(join(lib, "tokens", "palettes"));
    writeFileSync(join(lib, "tokens", "palettes", "ocean.css"), ".o{}");
    run();
    spoil(copy);
    bump();
    rmSync(join(lib, "tokens", "palettes"), { recursive: true });
    writeFileSync(join(lib, "tokens", "palettes"), ".p{}");
    const r = run();
    assert.equal(r.status, "halted-modified");
    assert.deepEqual(r.conflicts, ["tokens/palettes"]);
    cleanup();
  }
});

test("an upgrade never removes a file reached through a symlinked folder", () => {
  const { bump, copy, run, lock, cleanup } = upgradeFixture();
  const outside = mkdtempSync(join(tmpdir(), "wb-outside-"));
  writeFileSync(join(outside, "victim.css"), ".v{}");
  symlinkSync(outside, copy("tokens", "ext"), "junction");
  const record = lock();
  record.files["tokens/ext/victim.css"] = sha(".v{}");
  writeFileSync(copy(LOCK), JSON.stringify(record));
  bump();
  const r = run();
  assert.equal(r.status, "synced");
  assert.deepEqual(r.removed, []);
  assert.ok(exists(join(outside, "victim.css")));
  rmSync(copy("tokens", "ext")); // the link only, before cleanup walks the copy
  rmSync(outside, { recursive: true, force: true });
  cleanup();
});

test("a manifest path with a trailing slash or ./ still finds its anchor", () => {
  const { lib, bump, run, cleanup } = upgradeFixture();
  writeFileSync(join(lib, "extract.json"), JSON.stringify({ versionFile: "./VERSION", include: ["tokens/"] }));
  run({ force: true });
  assert.equal(run({ check: true }).status, "current");
  assert.equal(run().status, "noop");
  bump();
  assert.equal(run().status, "synced");
  cleanup();
});

test("--check reports a name that differs only in case as a rename, once, as a real run halts on it", () => {
  const { lib, copy, run, cleanup } = upgradeFixture();
  rmSync(join(lib, "tokens", "colors.css"));
  writeFileSync(join(lib, "tokens", "Colors.css"), ".c{color:red}");
  const r = run({ check: true });
  assert.equal(r.status, "renamed");
  assert.deepEqual(r.conflicts, ["tokens/colors.css → tokens/Colors.css"]);
  assert.equal(run().status, "halted-renamed");
  assert.ok(exists(copy("tokens", "colors.css")));
  cleanup();
});

test("on a case-sensitive disk, a dropped file with a shipped case variant is still removed", (t) => {
  const { lib, bump, copy, run, lock, cleanup } = upgradeFixture();
  if (exists(copy("tokens", "COLORS.CSS"))) { cleanup(); return t.skip("case-insensitive file system"); }
  writeFileSync(join(lib, "tokens", "Colors.css"), ".C{}");
  assert.equal(run().status, "restored"); // same version: copies it in next to colors.css and records both
  bump();
  rmSync(join(lib, "tokens", "Colors.css"));
  const r = run();
  assert.equal(r.status, "synced");
  assert.deepEqual(r.removed, ["tokens/Colors.css"]);
  assert.ok(!Object.hasOwn(lock().files, "tokens/Colors.css"));
  cleanup();
});

test("--check notes a missing hash record without failing", () => {
  const { bump, copy, run, cleanup } = upgradeFixture();
  assert.equal(run({ check: true }).unrecorded, false);
  rmSync(copy(LOCK));
  const current = run({ check: true });
  assert.equal(current.status, "current");
  assert.equal(current.unrecorded, true);
  bump();
  const stale = run({ check: true });
  assert.equal(stale.status, "stale");
  assert.equal(stale.unrecorded, true);
  cleanup();
});

test("--check on a stale copy with its record does not note it", () => {
  const { bump, run, cleanup } = upgradeFixture();
  bump();
  const r = run({ check: true });
  assert.equal(r.status, "stale");
  assert.equal(r.unrecorded, false);
  cleanup();
});

test("line endings alone are not a local edit", () => {
  const { bump, copy, run, cleanup } = upgradeFixture();
  writeFileSync(copy("VERSION"), "1.3.0\r\n");
  bump();
  assert.equal(run().status, "synced");
  cleanup();
});

test("an upgrade without a record halts unverified; --force upgrades and starts recording", () => {
  const { bump, copy, run, lock, cleanup } = upgradeFixture();
  rmSync(copy(LOCK));
  bump();
  const halted = run();
  assert.equal(halted.status, "halted-unverified");
  assert.equal(halted.recorded, "1.3.0");
  assert.ok(!exists(copy(LOCK)));
  assert.equal(readFileSync(copy("tokens", "colors.css"), "utf8"), ".c{color:red}");

  assert.equal(run({ force: true }).status, "synced");
  assert.equal(lock().version, "1.4.0");
  cleanup();
});

test("a record from another version, or an unreadable one, counts as no record", () => {
  const { bump, copy, run, lock, cleanup } = upgradeFixture();
  const record = lock();
  writeFileSync(copy(LOCK), JSON.stringify({ ...record, version: "1.2.0" }));
  bump();
  assert.equal(run().status, "halted-unverified");
  writeFileSync(copy(LOCK), "{ not json");
  assert.equal(run().status, "halted-unverified");
  cleanup();
});

test("a record key outside the copy is never read: only shipped paths are checked", () => {
  const { bump, copy, run, lock, cleanup } = upgradeFixture();
  const record = lock();
  record.files["../../outside.css"] = "sha256-" + "0".repeat(64);
  writeFileSync(copy(LOCK), JSON.stringify(record));
  bump();
  assert.equal(run().status, "synced");
  cleanup();
});

test("a current-version run writes a missing record without --force", () => {
  const { copy, run, lock, cleanup } = upgradeFixture();
  rmSync(copy(LOCK));
  assert.equal(run().status, "noop");
  assert.equal(lock().version, "1.3.0");

  rmSync(copy(LOCK));
  rmSync(copy("tokens", "colors.css"));
  assert.equal(run().status, "restored");
  assert.ok(exists(copy(LOCK)));
  cleanup();
});

test("a same-version run that halts does not write a record", () => {
  const { copy, run, cleanup } = upgradeFixture();
  rmSync(copy(LOCK));
  writeFileSync(copy("tokens", "colors.css"), ".c{color:hotpink}");
  assert.equal(run().status, "halted-modified");
  assert.ok(!exists(copy(LOCK)));
  cleanup();
});

test("an upgrade halts on a hand-made file at a path the new version starts shipping", () => {
  const { lib, bump, copy, run, cleanup } = upgradeFixture();
  writeFileSync(copy("tokens", "brand.css"), ".mine{}");
  bump();
  writeFileSync(join(lib, "tokens", "brand.css"), ".theirs{}");
  const r = run();
  assert.equal(r.status, "halted-modified");
  assert.deepEqual(r.conflicts, ["tokens/brand.css"]);
  assert.equal(readFileSync(copy("tokens", "brand.css"), "utf8"), ".mine{}");
  cleanup();
});

test("an upgrade spots an edit inside bytes that are not valid UTF-8", () => {
  const { lib, bump, copy, run, cleanup } = upgradeFixture();
  writeFileSync(join(lib, "tokens", "blob.bin"), Buffer.from([0x41, 0xff]));
  rmSync(copy(LOCK));
  run(); // same version: copies blob.bin back in and records it
  writeFileSync(copy("tokens", "blob.bin"), Buffer.from([0x41, 0xfe]));
  bump();
  assert.deepEqual(run().conflicts, ["tokens/blob.bin"]);
  cleanup();
});

test("an upgrade reports a folder where a recorded file was, instead of crashing", () => {
  const { bump, copy, run, cleanup } = upgradeFixture();
  rmSync(copy("tokens", "colors.css"));
  mkdirSync(copy("tokens", "colors.css"));
  bump();
  const r = run();
  assert.equal(r.status, "halted-modified");
  assert.deepEqual(r.conflicts, ["tokens/colors.css"]);
  cleanup();
});

test("a record written for another library counts as no record", () => {
  const { bump, copy, run, lock, cleanup } = upgradeFixture();
  const record = lock();
  writeFileSync(copy(LOCK), JSON.stringify({ ...record, library: "i18n" }));
  bump();
  assert.equal(run().status, "halted-unverified");
  cleanup();
});

test("a current-version run leaves a CRLF checkout of the record alone", () => {
  const { copy, run, cleanup } = upgradeFixture();
  const crlf = readFileSync(copy(LOCK), "utf8").replaceAll("\n", "\r\n");
  writeFileSync(copy(LOCK), crlf);
  assert.equal(run().status, "noop");
  assert.equal(readFileSync(copy(LOCK), "utf8"), crlf);
  cleanup();
});

test("an upgrade halts when a file sits where the new version ships a folder", () => {
  const { lib, bump, copy, run, cleanup } = upgradeFixture();
  writeFileSync(copy("tokens", "palettes"), "mine");
  bump();
  mkdirSync(join(lib, "tokens", "palettes"));
  writeFileSync(join(lib, "tokens", "palettes", "ocean.css"), ".o{}");
  const r = run();
  assert.equal(r.status, "halted-modified");
  assert.deepEqual(r.conflicts, ["tokens/palettes"]);
  assert.match(readFileSync(copy("tokens", "index.css"), "utf8"), /v1\.3\.0/, "nothing is written");
  cleanup();
});

test("a same-version run treats a CRLF checkout of any text file as unchanged", () => {
  const { lib, copy, run, cleanup } = upgradeFixture();
  writeFileSync(join(lib, "tokens", "types.d.ts"), "export {};\n");
  run({ force: true });
  writeFileSync(copy("tokens", "types.d.ts"), "export {};\r\n");
  writeFileSync(copy("VERSION"), "1.3.0\r\n");
  assert.equal(run().status, "noop");
  cleanup();
});

test("the version header keeps the anchor's bytes, so an untouched anchor passes an upgrade", () => {
  const { lib, bump, copy, run, cleanup } = upgradeFixture();
  writeFileSync(join(lib, "tokens", "index.css"), Buffer.concat([Buffer.from("/* caf"), Buffer.from([0xe9]), Buffer.from(" */\n.t{}")]));
  run({ force: true });
  assert.ok(readFileSync(copy("tokens", "index.css")).includes(Buffer.from([0x20, 0x63, 0x61, 0x66, 0xe9])));
  bump();
  assert.equal(run().status, "synced");
  cleanup();
});

test("a manifest anchor written with a forward slash is still hashed without its header", () => {
  const { lib, bump, run, cleanup } = upgradeFixture();
  writeFileSync(join(lib, "extract.json"), JSON.stringify({
    versionFile: "VERSION", include: ["tokens", "gallery"], exclude: ["gallery"], anchor: "tokens/index.css",
  }));
  run({ force: true });
  bump();
  assert.equal(run().status, "synced");
  cleanup();
});

test("a pre-release version reads back whole, so its record matches", () => {
  const { lib, copy, run, cleanup } = upgradeFixture();
  writeFileSync(join(lib, "VERSION"), "1.4.0-beta\n");
  run();
  assert.equal(readRecordedVersion(join(copy(), ".."), join("design-system", "tokens", "index.css")), "1.4.0-beta");
  assert.equal(run().status, "noop");
  cleanup();
});

test("a same-version run halts on a file where the library ships a folder, instead of crashing", () => {
  const { lib, copy, run, cleanup } = upgradeFixture();
  mkdirSync(join(lib, "tokens", "palettes"));
  writeFileSync(join(lib, "tokens", "palettes", "ocean.css"), ".o{}");
  writeFileSync(copy("tokens", "palettes"), "mine");
  const r = run();
  assert.equal(r.status, "halted-modified");
  assert.deepEqual(r.conflicts, ["tokens/palettes"]);
  cleanup();
});

test("a manifest include written with forward slashes still finds a blocking file", () => {
  const { lib, bump, copy, run, cleanup } = upgradeFixture();
  writeFileSync(join(lib, "extract.json"), JSON.stringify({
    versionFile: "VERSION", include: ["tokens", "extra/more.css"],
  }));
  run({ force: true });
  writeFileSync(copy("extra"), "mine");
  bump();
  mkdirSync(join(lib, "extra"), { recursive: true });
  writeFileSync(join(lib, "extra", "more.css"), ".m{}");
  const r = run();
  assert.equal(r.status, "halted-modified");
  assert.deepEqual(r.conflicts, ["extra"]);
  cleanup();
});
