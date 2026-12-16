import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync, cpSync, rmSync, rmdirSync, realpathSync } from "node:fs";
import { dirname, join, resolve, relative, isAbsolute, sep, posix } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

// Every path extract hands out or records is posix, so output reads the same on every machine.
const toPosix = (rel) => rel.split(sep).join("/");
// A manifest path as a key: posix, with "./" and doubled slashes gone.
const toKey = (entry) => posix.normalize(toPosix(entry));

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
    else out.push(toPosix(relative(base, abs)));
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
      files.push(toKey(entry));
    }
  }
  // The version file always travels with the copy so the consumer tree is self-describing (#8).
  const vf = toKey(manifest.versionFile);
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
  return manifest.anchor ? toKey(manifest.anchor) : posix.join(toPosix(manifest.include[0]), "index.css");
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
function comparable(buf, isAnchorFile) {
  if (!isText(buf)) return buf;
  return stripCr(isAnchorFile ? stripHeader(buf) : buf);
}

function contentHash(absFile, isAnchorFile) {
  return "sha256-" + createHash("sha256").update(comparable(readFileSync(absFile), isAnchorFile)).digest("hex");
}

// Key → hash for each file.
function hashFiles(dir, files, anchor) {
  const hashes = {};
  for (const rel of files) hashes[rel] = contentHash(join(dir, rel), rel === anchor);
  return hashes;
}

// The first path on the way to rel that has the wrong kind in the copy: a file where a
// folder must go, or a folder where rel's file must go. Either would make the copy fail.
function obstruction(targetLibDir, rel) {
  const segments = rel.split(/[\\/]/); // a manifest entry may use "/" on Windows
  for (let i = 1; i <= segments.length; i++) {
    const path = segments.slice(0, i).join("/");
    const abs = join(targetLibDir, path);
    if (!existsSync(abs)) return null;
    const isLast = i === segments.length;
    if (statSync(abs).isDirectory() === isLast) return isLast ? rel : path;
  }
  return null;
}

// --check: files whose copy is missing or differs from the library.
function findDrift(targetLibDir, files, anchor, libHashes) {
  return files.filter((rel) => {
    const targetFile = join(targetLibDir, rel);
    if (!existsSync(targetFile) || statSync(targetFile).isDirectory()) return true;
    return contentHash(targetFile, rel === anchor) !== libHashes[rel];
  });
}

// Whether a copy's file still holds what the record says was copied there. A shipped name
// the record lacks may be one the user renamed by hand after a case-only rename halted:
// the record still holds the old name, so a key that differs only in case counts too.
function recordMatcher(recordedHashes) {
  const byCase = new Map();
  for (const [key, hash] of Object.entries(recordedHashes)) {
    const lower = key.toLowerCase();
    byCase.set(lower, [...(byCase.get(lower) ?? []), hash]);
  }
  return (rel, current) => Object.hasOwn(recordedHashes, rel)
    ? current === recordedHashes[rel]
    : (byCase.get(rel.toLowerCase()) ?? []).includes(current);
}

// Whether every segment of key sits in the copy under that exact name. On Windows and macOS
// the file system answers for any case, and realpath keeps the case it was given.
function exactPath(targetLibDir, key) {
  let dir = targetLibDir;
  for (const name of key.split("/")) {
    try { if (!readdirSync(dir).includes(name)) return false; } catch { return false; }
    dir = join(dir, name);
  }
  return true;
}

// The file at key, if key is a plain path to a file inside the copy: its real path must be
// the key itself, in the same case, so a record key that leaves the copy, takes a detour
// ("a/../b"), passes through a symlink or names a file renamed by hand is never read or removed.
function fileInCopy(targetLibDir, key) {
  let abs;
  try { abs = assertWithinRoot(targetLibDir, key); } catch { return null; }
  if (!exactPath(targetLibDir, key) || statSync(abs).isDirectory()) return null;
  if (toPosix(relative(realpathSync(targetLibDir), realpathSync(abs))) !== key) return null;
  return abs;
}

function untouched(targetLibDir, key, anchor, recordedHashes) {
  if (!Object.hasOwn(recordedHashes, key)) return false;
  const abs = fileInCopy(targetLibDir, key);
  return abs !== null && contentHash(abs, key === anchor) === recordedHashes[key];
}

// A path of the wrong kind that the upgrade clears anyway, because planRemovals removes it:
// an untouched recorded file, or a folder holding only untouched recorded files. A folder
// with an empty folder inside would survive the removals, so it still blocks.
function clearable(targetLibDir, path, anchor, recordedHashes) {
  const abs = join(targetLibDir, path);
  if (!statSync(abs).isDirectory()) return untouched(targetLibDir, path, anchor, recordedHashes);
  const entries = readdirSync(abs, { recursive: true, withFileTypes: true });
  return entries.length > 0 && entries.every((entry) => {
    const full = join(entry.parentPath, entry.name);
    if (entry.isDirectory()) return readdirSync(full).length > 0;
    return untouched(targetLibDir, toPosix(relative(targetLibDir, full)), anchor, recordedHashes);
  });
}

// Paths of the wrong kind in the way of a shipped file that the removals won't clear.
// Either would make the copy fail halfway.
function findBlocked(targetLibDir, files, anchor, recordedHashes) {
  const blocked = new Set(files.map((rel) => obstruction(targetLibDir, rel)).filter(Boolean));
  return [...blocked].filter((path) => !clearable(targetLibDir, path, anchor, recordedHashes)).sort();
}

// Files a write would overwrite that hold content of the user's own: anything that differs
// from both the record (empty at the same version) and the library, or a path of the wrong
// kind that the upgrade won't clear. A missing file loses nothing; a file the library no
// longer ships is left to planRemovals.
function findConflicts(targetLibDir, files, anchor, libHashes, recordedHashes = {}) {
  const conflicts = new Set(findBlocked(targetLibDir, files, anchor, recordedHashes));
  const matchesRecord = recordMatcher(recordedHashes);
  for (const rel of files) {
    if (obstruction(targetLibDir, rel)) continue;
    const targetFile = join(targetLibDir, rel);
    if (!existsSync(targetFile)) continue;
    const current = contentHash(targetFile, rel === anchor);
    if (current === libHashes[rel] || matchesRecord(rel, current)) continue;
    conflicts.add(rel);
  }
  return [...conflicts].sort();
}

// ---- Hash record ----
// Every write leaves extract-lock.json in the copy: a hash per file as it was copied.
// On a version upgrade the copy can't be compared with the library (it changed on
// purpose), so a local edit is a file whose hash no longer matches the record.
const LOCK_FILE = "extract-lock.json";

// Keys go in code-unit order so the record is identical on every machine.
// Writes only when the content changes, so a noop run leaves the file alone
// (a CRLF checkout of the same record counts as unchanged). Carried entries are files the
// library no longer ships that are still in the copy: they keep their old hash, so the next
// upgrade removes them if untouched or lists them again as kept.
function writeLock(targetLibDir, libraryName, version, libHashes, carried = {}) {
  const file = join(targetLibDir, LOCK_FILE);
  const files = Object.fromEntries(Object.entries({ ...carried, ...libHashes }).sort(([a], [b]) => (a < b ? -1 : 1)));
  const json = Buffer.from(JSON.stringify({ library: libraryName, version, files }, null, 2) + "\n");
  if (!existsSync(file) || !stripCr(readFileSync(file)).equals(json)) writeFileSync(file, json);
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

// Shipped paths whose name in the copy differs only in case, as "copy name → shipped name".
// Windows and macOS would write the new content under the old name, so a case-only rename
// halts on every platform and the user renames by hand (git mv), which git also needs to see.
// A copy name the library still ships at that path is a case variant, not an old name.
function findCaseRenames(targetLibDir, files) {
  const shippedPaths = new Set(files.flatMap((rel) => rel.split("/").map((_, i, s) => s.slice(0, i + 1).join("/"))));
  const listings = new Map();
  const list = (dir) => {
    const abs = join(targetLibDir, dir);
    if (!listings.has(dir)) listings.set(dir, existsSync(abs) && statSync(abs).isDirectory() ? readdirSync(abs) : []);
    return listings.get(dir);
  };
  const renames = new Set();
  for (const rel of files) {
    const segments = rel.split("/");
    for (let i = 0; i < segments.length; i++) {
      const parent = segments.slice(0, i).join("/");
      const names = list(parent);
      if (names.includes(segments[i])) continue;
      const lower = segments[i].toLowerCase();
      const onDisk = names.find((name) => name.toLowerCase() === lower && !shippedPaths.has([...segments.slice(0, i), name].join("/")));
      if (onDisk) renames.add(`${[...segments.slice(0, i), onDisk].join("/")} → ${segments.slice(0, i + 1).join("/")}`);
      break;
    }
  }
  return [...renames].sort();
}

// Recorded files the library no longer ships. An untouched one is removed, so the copy
// holds only what the library ships; an edited one stays and is reported as kept. Only a
// key fileInCopy accepts is ever touched, so a key renamed by hand (file or folder) drops
// out: on Windows and macOS it would name the shipped file itself.
function planRemovals(targetLibDir, files, anchor, recordedHashes) {
  const shipped = new Set(files);
  const removed = [];
  const kept = [];
  for (const key of Object.keys(recordedHashes)) {
    const abs = shipped.has(key) ? null : fileInCopy(targetLibDir, key);
    if (!abs) continue;
    (contentHash(abs, key === anchor) === recordedHashes[key] ? removed : kept).push(key);
  }
  return { removed: removed.sort(), kept: kept.sort() };
}

const pick = (hashes, keys) => Object.fromEntries(keys.map((key) => [key, hashes[key]]));

// Deletes each file, then every folder on its way up that the delete left empty.
function removeFiles(targetLibDir, rels) {
  for (const rel of rels) {
    rmSync(join(targetLibDir, rel));
    for (let dir = dirname(rel); dir !== "."; dir = dirname(dir)) {
      if (readdirSync(join(targetLibDir, dir)).length) break;
      rmdirSync(join(targetLibDir, dir));
    }
  }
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
  const files = planCopy(libraryDir, manifest);
  const libHashes = hashFiles(libraryDir, files, anchor);
  // The record of the version the copy carries; at the same version, the current one.
  const lock = recorded === null ? null : readLock(targetLibDir, libraryName, recorded);
  // Without a record there is no telling an untouched dropped file from an edited one, so nothing goes.
  const recordedHashes = lock?.files ?? {};

  if (check) {
    // A note, not a failure: a copy made before the record existed would turn red in CI.
    // Without it the next upgrade halts unverified.
    const unrecorded = recorded !== null && !lock;
    if (recorded !== canonical) return { status: "stale", canonical, recorded, unrecorded };
    // A name that differs only in case passes the compare on Windows and macOS, and a real
    // run halts on it, so it comes first and alone: re-running extract would not fix it.
    const renames = findCaseRenames(targetLibDir, files);
    if (renames.length) return { status: "renamed", canonical, recorded, conflicts: renames, unrecorded };
    // Same version string can still hide content drift — compare the files themselves.
    const conflicts = findDrift(targetLibDir, files, anchor, libHashes);
    if (conflicts.length) return { status: "drifted", canonical, recorded, conflicts, unrecorded };
    return { status: "current", canonical, recorded, unrecorded };
  }

  if (!existsSync(targetLibDir)) {
    doCopy(libraryDir, targetLibDir, manifest);
    writeVersionHeader(targetLibDir, anchor, libraryName, canonical);
    writeLock(targetLibDir, libraryName, canonical, libHashes);
    return { status: "copied-fresh", canonical, files };
  }

  // Before any write, --force included: no flag makes a case-only rename land safely.
  const renames = findCaseRenames(targetLibDir, files);
  if (renames.length) return { status: "halted-renamed", canonical, recorded, conflicts: renames };

  if (recorded === canonical && !force) {
    const conflicts = findConflicts(targetLibDir, files, anchor, libHashes);
    if (conflicts.length) return { status: "halted-modified", canonical, conflicts };
    // A file the library dropped without a version bump goes the same way as on an upgrade.
    const { removed, kept } = planRemovals(targetLibDir, files, anchor, recordedHashes);
    removeFiles(targetLibDir, removed);
    // A deleted file has no local edit to lose, so put it back without --force.
    const missing = files.filter((rel) => !existsSync(join(targetLibDir, rel)));
    for (const rel of missing) {
      mkdirSync(dirname(join(targetLibDir, rel)), { recursive: true });
      cpSync(join(libraryDir, rel), join(targetLibDir, rel));
    }
    // The copy now matches the library, so a copy from before the record can start one here.
    writeLock(targetLibDir, libraryName, canonical, libHashes, pick(recordedHashes, kept));
    const status = missing.length ? "restored" : removed.length ? "synced" : "noop";
    return { status, canonical, files: missing, removed, kept };
  }

  if (recorded === null && readdirSync(targetLibDir).length && !force) {
    return { status: "halted-unknown", canonical };
  }

  // An upgrade: halt on a local edit the new version would overwrite.
  if (recorded !== null && !force) {
    if (!lock) return { status: "halted-unverified", canonical, recorded };
    const conflicts = findConflicts(targetLibDir, files, anchor, libHashes, recordedHashes);
    if (conflicts.length) return { status: "halted-modified", canonical, recorded, conflicts };
  }

  // --force skips the guard, but a path of the wrong kind that the removals won't clear
  // would still make the copy fail halfway, so stop before anything is removed.
  if (force) {
    const blocked = findBlocked(targetLibDir, files, anchor, recordedHashes);
    if (blocked.length) return { status: "halted-blocked", canonical, recorded, conflicts: blocked };
  }

  const { removed, kept } = planRemovals(targetLibDir, files, anchor, recordedHashes);
  removeFiles(targetLibDir, removed); // before the copy, so a path that changes kind is clear
  doCopy(libraryDir, targetLibDir, manifest);
  writeVersionHeader(targetLibDir, anchor, libraryName, canonical);
  writeLock(targetLibDir, libraryName, canonical, libHashes, pick(recordedHashes, kept));
  return { status: "synced", canonical, recorded, files, removed, kept };
}

// ---- CLI ----
const RENAME_HINT = "names that differ only in case from what the library ships (rename each by hand, e.g. git mv, then re-run)";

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
    const hint = {
      drifted: "content drift within the same version (re-run extract to sync)",
      "halted-blocked": "paths in the way of what the new version ships, as the other kind (move them out of the copy, then re-run)",
      "halted-renamed": RENAME_HINT,
      renamed: RENAME_HINT,
    }[r.status] ?? "locally-modified files (pass --force to overwrite; a path of the wrong kind has to be moved by hand)";
    console.error(`${hint}:\n  ` + r.conflicts.join("\n  "));
  }
  if (r.status === "halted-unverified") {
    console.error(`no hash record from an earlier extract of v${r.recorded}, so local edits can't be ruled out.\n` +
      "Check the copy for edits, then pass --force once to upgrade and start recording.");
  }
  if (r.unrecorded) {
    const fix = {
      stale: "the upgrade will halt unverified: check the copy for edits, then pass --force once.",
      drifted: "resolve the drift above first; the run that syncs it writes the record.",
      renamed: "rename those by hand first; the run that syncs the copy after that writes the record.",
      current: "run extract once without --check to write it.",
    }[r.status];
    console.error(`note: no hash record from an earlier extract of v${r.recorded} (extract-lock.json); ${fix}`);
  }
  if (r.status === "restored") console.log("put back files missing from the copy:\n  " + r.files.join("\n  "));
  if (r.removed?.length) console.log("removed untouched files the library no longer ships:\n  " + r.removed.join("\n  "));
  if (r.kept?.length) {
    console.log("kept files the library no longer ships, because they hold local edits (delete them once unused):\n  " +
      r.kept.join("\n  "));
  }
  process.exit(okStatuses.has(r.status) ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
