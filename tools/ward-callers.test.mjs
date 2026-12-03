// tools/ward-callers.test.mjs
// Every scaffold ships the Ward caller. Workbench's Dependabot scans only the
// root workflows, so nothing but this test would ever move the scaffold pins:
// they must match what Ward's own template pins, read from the sibling checkout.
// CI checks Ward out beside Workbench at the release the root caller pins, so a
// Dependabot bump of that pin fails here when the new release's templates differ
// from the scaffolds. The scaffold pins trail the root by one release by design:
// Ward's template pins the release before it.
// The Ward files are always read from the pinned commit, never from the ../ward
// working tree, which locally is usually on another branch or has edits. Each
// run exports them to a fresh private temp folder, removed when the process
// exits normally (a killed run leaves its ward-pinned-* folder behind).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const WORKBENCH = resolve(import.meta.dirname, "..");
const SCAFFOLDS = ["csharp-api", "csharp-console", "csharp-layered", "csharp-wpf", "web-react-ts", "web-vite"];
const CSHARP = SCAFFOLDS.filter((s) => s.startsWith("csharp-"));
const PIN = /dependabot-automerge\.yml@([0-9a-f]{40}) # (v[\d.]+)/;
// What Ward's tools read: their own modules, the templates and stacks.json,
// plus package.json in case a tool imports it.
const WARD_PATHS = ["tools", "templates", "stacks.json", "package.json"];
// A git hook sets GIT_DIR and its kin, and git obeys them over -C. This is
// Ward's own list (tools/git.mjs LOCAL_ENV): `git rev-parse --local-env-vars`
// without GIT_CONFIG and its kin, which carry config set on purpose.
const LOCAL_ENV = [
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_OBJECT_DIRECTORY",
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_IMPLICIT_WORK_TREE",
  "GIT_GRAFT_FILE",
  "GIT_INDEX_FILE",
  "GIT_NO_REPLACE_OBJECTS",
  "GIT_REPLACE_REF_BASE",
  "GIT_PREFIX",
  "GIT_SHALLOW_FILE",
  "GIT_COMMON_DIR",
];

const read = (...parts) => readFileSync(join(...parts), "utf8").replaceAll("\r\n", "\n");
const scaffold = (s, ...parts) => join(WORKBENCH, "scaffolds", s, ...parts);
const pinOf = (text) => {
  const m = text.match(PIN);
  assert.ok(m, "no pinned dependabot-automerge line");
  return `${m[1]} # ${m[2]}`;
};
const reason = (error) => (error.stderr?.toString().trim() || error.message).split("\n")[0];
// Windows names variables without regard to case, so the match ignores it too.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !LOCAL_ENV.includes(name.toUpperCase())));
const git = (cwd, args, input) =>
  execFileSync("git", ["-C", cwd, ...args], { env, input, maxBuffer: 64 * 1024 * 1024, stdio: "pipe" });

// ci.yml's sed: the first uses: line naming dependabot-automerge.yml@, and the
// last @ on it followed by 40 hex characters. That line without one means no pin.
const rootPin = () => {
  const line = read(WORKBENCH, ".github", "workflows", "ward.yml")
    .split("\n")
    .find((l) => /^ *uses: .*dependabot-automerge\.yml@/.test(l));
  return line?.match(/.*@([0-9a-f]{40})/)?.[1];
};

// ../ward beside this checkout, then beside the main checkout when this is a
// linked worktree (.claude/worktrees/<name>).
const wardCandidates = () => {
  const candidates = [resolve(WORKBENCH, "..", "ward")];
  try {
    const common = resolve(WORKBENCH, git(WORKBENCH, ["rev-parse", "--git-common-dir"]).toString().trim());
    candidates.push(resolve(dirname(common), "..", "ward"));
  } catch {}
  return [...new Set(candidates)];
};

// Why a candidate can't serve the pinned commit, or null when it can.
const unusable = (checkout, sha) => {
  if (!existsSync(checkout)) return `no sibling Ward checkout at ${checkout}`;
  try {
    // An empty prefix means a repo of its own, not a folder inside another one.
    if (git(checkout, ["rev-parse", "--show-prefix"]).toString().trim() !== "") {
      return `${checkout} is not a git checkout of its own`;
    }
  } catch (error) {
    return `git could not read ${checkout}: ${reason(error)}`;
  }
  try {
    git(checkout, ["cat-file", "-e", `${sha}^{commit}`]);
  } catch (error) {
    return `${checkout} has no commit ${sha} (run git -C ${checkout} fetch --tags): ${reason(error)}`;
  }
  try {
    git(checkout, ["cat-file", "-e", `${sha}:templates/ward.yml`]);
  } catch (error) {
    return `Ward ${sha} has no templates/ward.yml: ${reason(error)}`;
  }
  return null;
};

// Ward at the release the root caller pins: { dir } to test against, or { skip }.
// Nothing here may throw: a crash would take the tests that need no Ward with it.
const wardAtRootPin = () => {
  let sha;
  try {
    sha = rootPin();
  } catch (error) {
    return { skip: `could not read the root caller: ${reason(error)}` };
  }
  if (!sha) return { skip: "no 40-hex dependabot-automerge pin on the root caller's first automerge uses: line" };
  const reasons = wardCandidates().map((candidate) => [candidate, unusable(candidate, sha)]);
  const checkout = reasons.find(([, why]) => why === null)?.[0];
  if (!checkout) return { skip: reasons[0][1] };

  try {
    const dir = mkdtempSync(join(tmpdir(), "ward-pinned-"));
    // A scanner still holding a fresh file must not turn a green run red at exit.
    process.on("exit", () => {
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
      } catch {}
    });
    const files = git(checkout, ["ls-tree", "-r", "-z", "--name-only", sha, "--", ...WARD_PATHS])
      .toString()
      .split("\0")
      .filter((file) => file && !file.endsWith(".test.mjs"));
    // One cat-file process for every file: "<oid> blob <size>\n<content>\n" each.
    const batch = git(checkout, ["cat-file", "--batch"], files.map((file) => `${sha}:${file}\n`).join(""));
    let at = 0;
    for (const file of files) {
      const eol = batch.indexOf(10, at);
      const [, type, size] = batch.subarray(at, eol).toString().split(" ");
      if (type !== "blob") throw new Error(`${sha}:${file} is ${type ?? "unreadable"}`);
      const start = eol + 1;
      const end = start + Number(size);
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), batch.subarray(start, end));
      at = end + 1;
    }
    return { dir };
  } catch (error) {
    return { skip: `could not export Ward ${sha}: ${reason(error)}` };
  }
};
const ward = wardAtRootPin();
const WARD = ward.dir ?? tmpdir();
const wardTemplate = join(WARD, "templates", "ward.yml");
const noWard = ward.skip ?? false;
const wardModule = (file) => import(pathToFileURL(join(WARD, "tools", file)));
const wardDependabot = join(WARD, "templates", "dependabot.yml");
const noWardDependabot =
  noWard || (existsSync(wardDependabot) ? false : "no templates/dependabot.yml in Ward at the pinned release");

test("CI has the sibling Ward checkout, so the Ward tests below run", { skip: !process.env.CI }, () => {
  assert.equal(noWard, false, noWard);
  assert.equal(noWardDependabot, false, noWardDependabot);
});

test("the git variables this test drops are Ward's LOCAL_ENV list", { skip: noWard }, async () => {
  const { LOCAL_ENV: wardList } = await wardModule("git.mjs");
  assert.deepEqual(LOCAL_ENV, wardList);
});

for (const s of SCAFFOLDS) {
  test(`scaffolds/${s} ships ward.yml, repo-hygiene.yml and dependabot.yml, and no ci.yml`, () => {
    const workflows = readdirSync(scaffold(s, ".github", "workflows")).sort();
    assert.deepEqual(workflows, ["repo-hygiene.yml", "ward.yml"]);
    assert.ok(existsSync(scaffold(s, ".github", "dependabot.yml")), "missing .github/dependabot.yml");
  });
}

test("every scaffold pins the same dependabot-automerge commit", () => {
  const pins = new Set(SCAFFOLDS.map((s) => pinOf(read(scaffold(s, ".github", "workflows", "ward.yml")))));
  assert.equal(pins.size, 1, `scaffold pins differ: ${[...pins].join(", ")}`);
});

test("scaffold automerge pins match Ward's templates/ward.yml", { skip: noWard }, () => {
  const expected = pinOf(read(wardTemplate));
  for (const s of SCAFFOLDS) {
    assert.equal(
      pinOf(read(scaffold(s, ".github", "workflows", "ward.yml"))),
      expected,
      `scaffolds/${s} pins a different automerge commit than Ward's template`,
    );
  }
});

test("C# scaffolds carry Ward's Directory.Build.props unchanged", { skip: noWard }, () => {
  const expected = read(WARD, "templates", "Directory.Build.props");
  for (const s of CSHARP) {
    assert.equal(read(scaffold(s, "Directory.Build.props")), expected, `scaffolds/${s}/Directory.Build.props drifted`);
  }
});

test("C# scaffolds keep .cs files CRLF and mark EF migrations as generated", () => {
  for (const s of CSHARP) {
    assert.match(read(scaffold(s, ".gitattributes")), /^\*\.cs text eol=crlf$/m, `scaffolds/${s}/.gitattributes`);
    assert.match(
      read(scaffold(s, ".editorconfig")),
      /^\[\*\*\/Migrations\/\*\.cs\]\ngenerated_code = true$/m,
      `scaffolds/${s}/.editorconfig`,
    );
  }
});

// The caller is what Ward's skill writes for the scaffold's inputs: every input
// the template knows, in its order, with its comment in the template's column.
// A scaffold may add comment-only note lines inside the with: block.
const INPUT = /^\s+([\w-]+):\s*("([^"]*)"|[^\s#]*)\s*(#.*)?$/;
const callerLines = (s) => read(scaffold(s, ".github", "workflows", "ward.yml")).split("\n");
const withRange = (lines) => {
  const start = lines.indexOf("    with:");
  const end = lines.findIndex((l, i) => i > start && l.trim() === "");
  return [start, end];
};
const inputsOf = (lines) => {
  const [start, end] = withRange(lines);
  const inputs = {};
  for (const line of lines.slice(start + 1, end)) {
    const m = line.match(INPUT);
    if (m) inputs[m[1]] = m[3] ?? m[2];
  }
  return inputs;
};
const withoutNotes = (lines) => {
  const [start, end] = withRange(lines);
  return lines.filter((l, i) => !(i > start && i < end && /^\s*#/.test(l)));
};

test("scaffold callers are Ward's template rendered with the scaffold's inputs", { skip: noWard }, async () => {
  const { renderCaller } = await wardModule("apply.mjs");
  const template = read(wardTemplate);
  for (const s of SCAFFOLDS) {
    const lines = callerLines(s);
    assert.equal(
      withoutNotes(lines).join("\n"),
      renderCaller(template, inputsOf(lines)),
      `scaffolds/${s}/.github/workflows/ward.yml drifted from Ward's template`,
    );
  }
});

// The Dependabot config is what Ward's skill writes for the scaffold's stacks.
// csharp-console ships no .csproj (its init.sh runs inside a fresh
// `dotnet new console` folder), so its nuget block is added by hand here.
const EXTRA_ECOSYSTEMS = { "csharp-console": [{ ecosystem: "nuget", directory: "/" }] };

test("scaffold dependabot.yml files are Ward's template rendered for the scaffold's stacks", { skip: noWardDependabot }, async () => {
  const { planFiles, renderDependabot } = await wardModule("apply.mjs");
  const template = read(wardDependabot);
  for (const s of SCAFFOLDS) {
    // planFiles only reads; its ecosystems are what the skill renders from.
    const { ecosystems } = planFiles(scaffold(s));
    assert.equal(
      read(scaffold(s, ".github", "dependabot.yml")),
      renderDependabot(template, [...ecosystems, ...(EXTRA_ECOSYSTEMS[s] ?? [])]),
      `scaffolds/${s}/.github/dependabot.yml drifted from Ward's template`,
    );
  }
});
