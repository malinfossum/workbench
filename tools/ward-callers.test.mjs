// tools/ward-callers.test.mjs
// Every scaffold ships the Ward caller. Workbench's Dependabot scans only the
// root workflows, so nothing but this test would ever move the scaffold pins:
// they must match what Ward's own template pins, read from the sibling checkout.
// CI checks Ward out beside Workbench at the release the root caller pins, so a
// Dependabot bump of that pin fails here when the new release's templates differ
// from the scaffolds. The scaffold pins trail the root by one release by design:
// Ward's template pins the release before it.
// A local ../ward is usually on another branch, so when its HEAD is not the
// pinned commit, the files Ward's tools need are exported at that commit to a
// temp folder and the tests run against that, the same release CI checks out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const WORKBENCH = resolve(import.meta.dirname, "..");
const WARD_CHECKOUT = resolve(WORKBENCH, "..", "ward");
const SCAFFOLDS = ["csharp-api", "csharp-console", "csharp-layered", "csharp-wpf", "web-react-ts", "web-vite"];
const CSHARP = SCAFFOLDS.filter((s) => s.startsWith("csharp-"));
const PIN = /dependabot-automerge\.yml@([0-9a-f]{40}) # (v[\d.]+)/;
// What Ward's tools read: their own modules, the templates, stacks.json, and
// package.json for the ESM module type.
const WARD_PATHS = ["tools", "templates", "stacks.json", "package.json"];

const read = (...parts) => readFileSync(join(...parts), "utf8").replaceAll("\r\n", "\n");
const scaffold = (s, ...parts) => join(WORKBENCH, "scaffolds", s, ...parts);
const pinOf = (text) => {
  const m = text.match(PIN);
  assert.ok(m, "no pinned dependabot-automerge line");
  return `${m[1]} # ${m[2]}`;
};

// Ward at the release the root caller pins: { dir } to test against, or { skip }.
const wardAtRootPin = () => {
  if (!existsSync(join(WARD_CHECKOUT, "templates", "ward.yml"))) return { skip: "no sibling Ward checkout at ../ward" };
  const sha = read(WORKBENCH, ".github", "workflows", "ward.yml").match(PIN)?.[1];
  if (!sha) return { skip: "no pinned dependabot-automerge line in the root caller" };
  const git = (...args) => execFileSync("git", ["-C", WARD_CHECKOUT, ...args], { stdio: ["ignore", "pipe", "ignore"] });
  try {
    if (git("rev-parse", "HEAD").toString().trim() === sha) return { dir: WARD_CHECKOUT };
    git("cat-file", "-e", `${sha}^{commit}`);
  } catch {
    return { skip: `../ward has no commit ${sha}; run git -C ../ward fetch --tags` };
  }
  const dir = mkdtempSync(join(tmpdir(), "ward-pinned-"));
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  const files = git("ls-tree", "-r", "--name-only", "-z", sha, "--", ...WARD_PATHS).toString().split("\0").filter(Boolean);
  for (const file of files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), git("show", `${sha}:${file}`));
  }
  return { dir };
};
const ward = wardAtRootPin();
const WARD = ward.dir ?? WARD_CHECKOUT;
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
