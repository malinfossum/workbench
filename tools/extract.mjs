import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync, cpSync } from "node:fs";
import { dirname, join, resolve, relative, isAbsolute, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function loadManifest(libraryDir) {
  const manifestPath = join(libraryDir, "extract.json");
  if (!existsSync(manifestPath)) {
    throw new Error(`No extract.json in ${libraryDir} — refusing to copy.`);
  }
  let data;
  try {
    data = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (e) {
    throw new Error(`Malformed extract.json in ${libraryDir}: ${e.message}`);
  }
  for (const key of Object.keys(data)) {
    if (DANGEROUS_KEYS.has(key)) throw new Error(`Refusing manifest with dangerous key "${key}".`);
  }
  const include = Array.isArray(data.include) ? data.include : null;
  if (!include || include.length === 0) {
    throw new Error(`extract.json in ${libraryDir} needs a non-empty "include" array.`);
  }
  return {
    versionFile: typeof data.versionFile === "string" ? data.versionFile : "VERSION",
    include,
    exclude: Array.isArray(data.exclude) ? data.exclude : [],
    anchor: typeof data.anchor === "string" ? data.anchor : null,
  };
}

export function assertWithinRoot(root, entry) {
  const abs = resolve(root, entry);
  const rel = relative(resolve(root), abs);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(`Path "${entry}" escapes ${root} — refusing.`);
  }
  return abs;
}

function walkFiles(absDir, base) {
  const out = [];
  for (const name of readdirSync(absDir)) {
    const abs = join(absDir, name);
    if (statSync(abs).isDirectory()) out.push(...walkFiles(abs, base));
    else out.push(relative(base, abs));
  }
  return out;
}

export function planCopy(libraryDir, manifest) {
  const exclude = new Set(manifest.exclude);
  const files = [];
  for (const entry of manifest.include) {
    if (exclude.has(entry)) continue;
    const abs = assertWithinRoot(libraryDir, entry);
    if (!existsSync(abs)) continue;
    if (statSync(abs).isDirectory()) {
      for (const rel of walkFiles(abs, libraryDir)) files.push(rel);
    } else {
      files.push(entry);
    }
  }
  // The version file always travels with the copy so the consumer tree is self-describing (#8).
  const vf = manifest.versionFile;
  if (existsSync(assertWithinRoot(libraryDir, vf)) && !files.includes(vf)) files.push(vf);
  return files;
}

export function readCanonicalVersion(libraryDir, manifest) {
  return readFileSync(assertWithinRoot(libraryDir, manifest.versionFile), "utf8").trim();
}

// The anchor is the file that carries the version header. CSS libraries default
// to <first include>/index.css; a JS library names its own (e.g. "index.js") —
// the /* */ header is valid in both.
export function anchorRel(manifest) {
  return manifest.anchor ?? join(manifest.include[0], "index.css");
}

const HEADER_LINE_RE = /^\/\* workbench-lib:.*\*\/\r?\n?/;
// The version ends at the comma the writer emits, or at the spaced dash of older stamps,
// so a pre-release like 1.4.0-beta reads back whole.
const HEADER_READ_RE = /^\/\* workbench-lib:\s*\S+\s+v(\S+?)(?:,|\s+(?:—|-)).*\*\//;

export function readRecordedVersion(targetLibDir, anchor) {
  const file = join(targetLibDir, anchor);
  if (!existsSync(file)) return null;
  const firstLine = readFileSync(file, "utf8").split("\n", 1)[0];
  const m = firstLine.match(HEADER_READ_RE);
  return m ? m[1] : null;
}

export function writeVersionHeader(targetLibDir, anchor, libraryName, version) {
  const file = join(targetLibDir, anchor);
  const header = `/* workbench-lib: ${libraryName} v${version}, extracted; edit in the workbench, not here */`;
  const existing = existsSync(file) ? readFileSync(file) : Buffer.alloc(0);
  // Bytes, not text: a UTF-8 round trip would turn any invalid byte into U+FFFD.
  writeFileSync(file, Buffer.concat([Buffer.from(`${header}\n`), stripHeader(existing)]));
}

// Text compares must ignore CRLF/LF: a Windows working tree can hold CRLF for a
// file git stores as LF, and that is not content drift. A file is text by git's own
// test (no NUL byte in its first 8000 bytes); binary stays byte-exact. Everything stays
// bytes: decoding first would fold distinct invalid UTF-8 into one U+FFFD.
const isText = (buf) => !buf.subarray(0, 8000).includes(0);
const toPosix = (rel) => rel.split(sep).join("/");
const isAnchor = (rel, anchor) => toPosix(rel) === toPosix(anchor);

function normalizeEol(buffer) {
  return buffer.toString("utf8").replaceAll("\r\n", "\n");
}

function stripHeader(buf) {
  const header = buf.toString("latin1", 0, Math.min(buf.length, 512)).match(HEADER_LINE_RE);
  return header ? buf.subarray(header[0].length) : buf; // latin1 keeps one char per byte
}

function stripCr(buf) {
  const parts = [];
  let from = 0;
  for (let i = 0; i < buf.length - 1; i++) {
    if (buf[i] === 0x0d && buf[i + 1] === 0x0a) {
      parts.push(buf.subarray(from, i));
      from = i + 1;
    }
  }
  parts.push(buf.subarray(from));
  return Buffer.concat(parts);
}

// The bytes two copies of a file are compared by: LF endings for text, the anchor
// without its version header.
function comparable(buf, anchor) {
  if (!isText(buf)) return buf;
  return stripCr(anchor ? stripHeader(buf) : buf);
}

// Files whose target copy differs from canonical (anchor compared without its version header).
function findDrift(libraryDir, targetLibDir, manifest, anchor, { requirePresent = false } = {}) {
  return planCopy(libraryDir, manifest).filter((rel) => {
    const targetFile = join(targetLibDir, rel);
    if (!existsSync(targetFile)) return requirePresent;
    if (statSync(targetFile).isDirectory()) return true;
    const a = isAnchor(rel, anchor);
    return !comparable(readFileSync(join(libraryDir, rel)), a).equals(comparable(readFileSync(targetFile), a));
  });
}

// ---- Hash record ----
// Every write leaves extract-lock.json in the copy: a hash per file as it was copied.
// On a version upgrade the copy can't be compared with the library (it changed on
// purpose), so a local edit is a file whose hash no longer matches the record.
const LOCK_FILE = "extract-lock.json";

function contentHash(absFile, anchor) {
  return "sha256-" + createHash("sha256").update(comparable(readFileSync(absFile), anchor)).digest("hex");
}

function lockJson(libraryDir, manifest, anchor, libraryName, version) {
  const files = {};
  // Code-point order, not locale order, so the record is byte-identical on every machine.
  for (const rel of planCopy(libraryDir, manifest).sort((a, b) => (toPosix(a) < toPosix(b) ? -1 : 1))) {
    files[toPosix(rel)] = contentHash(join(libraryDir, rel), isAnchor(rel, anchor));
  }
  return JSON.stringify({ library: libraryName, version, files }, null, 2) + "\n";
}

// Writes only when the content changes, so a noop run leaves the file alone
// (a CRLF checkout of the same record counts as unchanged).
function writeLock(libraryDir, targetLibDir, manifest, anchor, libraryName, version) {
  const file = join(targetLibDir, LOCK_FILE);
  const json = lockJson(libraryDir, manifest, anchor, libraryName, version);
  if (!existsSync(file) || normalizeEol(readFileSync(file)) !== json) writeFileSync(file, json);
}

// The record for this library at the version the copy carries, or null when it is
// missing, unreadable, or written for another library or version.
function readLock(targetLibDir, libraryName, version) {
  try {
    const lock = JSON.parse(readFileSync(join(targetLibDir, LOCK_FILE), "utf8"));
    if (lock?.library !== libraryName || lock.version !== version) return null;
    if (!lock.files || typeof lock.files !== "object") return null;
    return lock;
  } catch {
    return null;
  }
}

// Files the new version would overwrite that hold content of the user's own: a recorded
// file that changed since the last extract, or a hand-made file at a path the new version
// starts shipping. A missing file, or one that already matches the new version, loses nothing.
// A file the new version no longer ships is never touched, so it is not checked.
function findLocalEdits(libraryDir, targetLibDir, manifest, anchor, lock) {
  const edits = new Set();
  for (const rel of planCopy(libraryDir, manifest)) {
    // A file where the new version needs a folder would make the copy fail halfway.
    const blocker = blockingParent(targetLibDir, rel);
    if (blocker) { edits.add(blocker); continue; }
    const targetFile = join(targetLibDir, rel);
    if (!existsSync(targetFile)) continue;
    if (statSync(targetFile).isDirectory()) { edits.add(rel); continue; }
    const key = toPosix(rel);
    const recorded = Object.hasOwn(lock.files, key) ? lock.files[key] : null;
    const current = contentHash(targetFile, isAnchor(rel, anchor));
    if (current === recorded) continue;
    if (current === contentHash(join(libraryDir, rel), isAnchor(rel, anchor))) continue;
    edits.add(rel);
  }
  return [...edits].sort();
}

// The first folder on the way to rel that exists in the copy as a file, or null.
function blockingParent(targetLibDir, rel) {
  const segments = rel.split(/[\\/]/); // a manifest entry may use "/" on Windows
  for (let i = 1; i < segments.length; i++) {
    const parent = join(...segments.slice(0, i));
    const abs = join(targetLibDir, parent);
    if (!existsSync(abs)) return null;
    if (!statSync(abs).isDirectory()) return parent;
  }
  return null;
}

function doCopy(libraryDir, targetLibDir, manifest) {
  const exclude = new Set(manifest.exclude);
  mkdirSync(targetLibDir, { recursive: true });
  for (const entry of manifest.include) {
    if (exclude.has(entry)) continue;
    const src = assertWithinRoot(libraryDir, entry);
    if (!existsSync(src)) continue;
    cpSync(src, join(targetLibDir, entry), { recursive: true });
  }
  const vf = assertWithinRoot(libraryDir, manifest.versionFile);
  if (existsSync(vf)) cpSync(vf, join(targetLibDir, manifest.versionFile));
}

export function extract({ libraryName, workbenchRoot, targetDir, check = false, force = false }) {
  const librariesDir = assertWithinRoot(workbenchRoot, "libraries");
  const libraryDir = assertWithinRoot(librariesDir, libraryName); // rejects "../x"
  if (!existsSync(libraryDir)) throw new Error(`Unknown library "${libraryName}".`);

  const manifest = loadManifest(libraryDir);
  const canonical = readCanonicalVersion(libraryDir, manifest);
  const anchor = anchorRel(manifest);
  assertWithinRoot(libraryDir, anchor); // a manifest anchor of "../x" must not escape
  const targetLibDir = join(resolve(targetDir), libraryName);
  const recorded = readRecordedVersion(targetLibDir, anchor);

  if (check) {
    if (recorded !== canonical) return { status: "stale", canonical, recorded };
    // Same version string can still hide content drift — compare the files themselves.
    const conflicts = findDrift(libraryDir, targetLibDir, manifest, anchor, { requirePresent: true });
    if (conflicts.length) return { status: "drifted", canonical, recorded, conflicts };
    return { status: "current", canonical, recorded };
  }

  if (!existsSync(targetLibDir)) {
    doCopy(libraryDir, targetLibDir, manifest);
    writeVersionHeader(targetLibDir, anchor, libraryName, canonical);
    writeLock(libraryDir, targetLibDir, manifest, anchor, libraryName, canonical);
    return { status: "copied-fresh", canonical, files: planCopy(libraryDir, manifest) };
  }

  if (recorded === canonical && !force) {
    const conflicts = [...new Set([
      ...findDrift(libraryDir, targetLibDir, manifest, anchor),
      ...planCopy(libraryDir, manifest).map((rel) => blockingParent(targetLibDir, rel)).filter(Boolean),
    ])].sort();
    if (conflicts.length) return { status: "halted-modified", canonical, conflicts };
    // A deleted file has no local edit to lose, so put it back without --force.
    const missing = planCopy(libraryDir, manifest).filter((rel) => !existsSync(join(targetLibDir, rel)));
    for (const rel of missing) {
      mkdirSync(dirname(join(targetLibDir, rel)), { recursive: true });
      cpSync(join(libraryDir, rel), join(targetLibDir, rel));
    }
    // The copy now matches the library, so a copy from before the record can start one here.
    writeLock(libraryDir, targetLibDir, manifest, anchor, libraryName, canonical);
    if (!missing.length) return { status: "noop", canonical };
    return { status: "restored", canonical, files: missing };
  }

  if (recorded === null && readdirSync(targetLibDir).length && !force) {
    return { status: "halted-unknown", canonical };
  }

  // An upgrade: halt on a local edit the new version would overwrite.
  if (recorded !== null && !force) {
    const lock = readLock(targetLibDir, libraryName, recorded);
    if (!lock) return { status: "halted-unverified", canonical, recorded };
    const conflicts = findLocalEdits(libraryDir, targetLibDir, manifest, anchor, lock);
    if (conflicts.length) return { status: "halted-modified", canonical, recorded, conflicts };
  }

  doCopy(libraryDir, targetLibDir, manifest);
  writeVersionHeader(targetLibDir, anchor, libraryName, canonical);
  writeLock(libraryDir, targetLibDir, manifest, anchor, libraryName, canonical);
  return { status: "synced", canonical, recorded, files: planCopy(libraryDir, manifest) };
}

// ---- CLI ----
function main(argv) {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const [library, target] = argv.filter((a) => !a.startsWith("--"));
  if (!library || !target) {
    console.error("usage: node tools/extract.mjs <library> <target-dir> [--check] [--force]");
    process.exit(1);
  }
  const workbenchRoot = fileURLToPath(new URL("..", import.meta.url));
  let r;
  try {
    r = extract({ libraryName: library, workbenchRoot, targetDir: target,
                  check: flags.has("--check"), force: flags.has("--force") });
  } catch (e) {
    console.error(`extract: ${e.message}`);
    process.exit(1);
  }
  const okStatuses = new Set(["current", "copied-fresh", "noop", "restored", "synced"]);
  console.log(`extract: ${library} → ${target}  [${r.status}${r.canonical ? " v" + r.canonical : ""}]`);
  if (r.conflicts?.length) {
    const hint = r.status === "drifted" ? "content drift within the same version (re-run extract to sync)" : "locally-modified files (pass --force to overwrite)";
    console.error(`${hint}:\n  ` + r.conflicts.join("\n  "));
  }
  if (r.status === "halted-unverified") {
    console.error(`no hash record from an earlier extract of v${r.recorded}, so local edits can't be ruled out.\n` +
      "Check the copy for edits, then pass --force once to upgrade and start recording.");
  }
  if (r.status === "restored") console.log("put back files missing from the copy:\n  " + r.files.join("\n  "));
  process.exit(okStatuses.has(r.status) ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
