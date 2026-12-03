// tools/ward-callers.test.mjs
// Every scaffold ships the Ward caller. Workbench's Dependabot scans only the
// root workflows, so nothing but this test would ever move the scaffold pins:
// they must match what Ward's own template pins, read from the sibling checkout.
// CI checks Ward out beside Workbench at the release the root caller pins, so a
// Dependabot bump of that pin fails here when the new release's templates differ
// from the scaffolds. The scaffold pins trail the root by one release by design:
// Ward's template pins the release before it.
// The Ward files are always read from the pinned commit, never from the ../ward
// working tree, which locally is usually on another branch or has edits. They
// are exported once per commit to a temp folder and reused from there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const WORKBENCH = resolve(import.meta.dirname, "..");
const SCAFFOLDS = ["csharp-api", "csharp-console", "csharp-layered", "csharp-wpf", "web-react-ts", "web-vite"];
const CSHARP = SCAFFOLDS.filter((s) => s.startsWith("csharp-"));
const PIN = /dependabot-automerge\.yml@([0-9a-f]{40}) # (v[\d.]+)/;
// The rule ci.yml's sed uses to pick the Ward commit it checks out.
const ROOT_PIN = /^\s*uses: .*dependabot-automerge\.yml@([0-9a-f]{40})/m;
// What Ward's tools read: their own modules, the templates and stacks.json.
const WARD_PATHS = ["tools", "templates", "stacks.json"];

const read = (...parts) => readFileSync(join(...parts), "utf8").replaceAll("\r\n", "\n");
const scaffold = (s, ...parts) => join(WORKBENCH, "scaffolds", s, ...parts);
const pinOf = (text) => {
  const m = text.match(PIN);
  assert.ok(m, "no pinned dependabot-automerge line");
  return `${m[1]} # ${m[2]}`;
};
const reason = (error) => (error.stderr?.toString().trim() || error.message).split("\n")[0];

// A git hook sets GIT_DIR and friends, which win over -C and would point every
// call at Workbench. Ward's own tools/git.mjs drops them the same way.
const scrubbedEnv = () => {
  const env = { ...process.env };
  const local = execFileSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8" });
  for (const name of local.split(/\r?\n/).filter(Boolean)) delete env[name];
  return env;
};

// Ward at the release the root caller pins: { dir } to test against, or { skip }.
const wardAtRootPin = () => {
  const sha = read(WORKBENCH, ".github", "workflows", "ward.yml").match(ROOT_PIN)?.[1];
  if (!sha) return { skip: "no pinned dependabot-automerge uses: line in the root caller" };
  let git;
  try {
    const env = scrubbedEnv();
    git = (cwd, args, input) =>
      execFileSync("git", ["-C", cwd, ...args], { env, input, maxBuffer: 64 * 1024 * 1024, stdio: "pipe" });
  } catch (error) {
    return { skip: `git could not run: ${reason(error)}` };
  }
  // Beside the main checkout, so a run from a worktree finds the same ../ward.
  let checkout = resolve(WORKBENCH, "..", "ward");
  try {
    const common = git(WORKBENCH, ["rev-parse", "--path-format=absolute", "--git-common-dir"]).toString().trim();
    checkout = resolve(dirname(common), "..", "ward");
  } catch {}
  if (!existsSync(checkout)) return { skip: `no sibling Ward checkout at ${checkout}` };
  try {
    git(checkout, ["rev-parse", "--git-dir"]);
  } catch (error) {
    return { skip: `git could not read ${checkout}: ${reason(error)}` };
  }
  try {
    git(checkout, ["cat-file", "-e", `${sha}:templates/ward.yml`]);
  } catch {
    return { skip: `${checkout} has no commit ${sha} with templates/ward.yml; run git -C ${checkout} fetch --tags` };
  }

  const dir = join(tmpdir(), `ward-${sha}`);
  if (existsSync(join(dir, ".complete"))) return { dir };
  let staging;
  try {
    const files = git(checkout, ["ls-tree", "-r", "-z", "--name-only", sha, "--", ...WARD_PATHS])
      .toString()
      .split("\0")
      .filter((file) => file && !file.endsWith(".test.mjs"));
    // One cat-file process for every file: "<oid> blob <size>\n<content>\n" each.
    const batch = git(checkout, ["cat-file", "--batch"], files.map((file) => `${sha}:${file}\n`).join(""));
    staging = mkdtempSync(join(tmpdir(), `ward-${sha.slice(0, 7)}-`));
    let at = 0;
    for (const file of files) {
      const eol = batch.indexOf(10, at);
      const [, type, size] = batch.subarray(at, eol).toString().split(" ");
      if (type !== "blob") throw new Error(`${sha}:${file} is ${type ?? "unreadable"}`);
      const start = eol + 1;
      const end = start + Number(size);
      mkdirSync(dirname(join(staging, file)), { recursive: true });
      writeFileSync(join(staging, file), batch.subarray(start, end));
      at = end + 1;
    }
    writeFileSync(join(staging, ".complete"), sha);
    try {
      renameSync(staging, dir);
      staging = undefined;
    } catch (error) {
      // Another test run exported the same commit first.
      if (!existsSync(join(dir, ".complete"))) throw error;
      rmSync(staging, { recursive: true, force: true });
    }
  } catch (error) {
    if (staging) rmSync(staging, { recursive: true, force: true });
    return { skip: `could not export Ward ${sha}: ${reason(error)}` };
  }
  return { dir };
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
