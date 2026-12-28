// tools/scaffold-docs.test.mjs
// Every scaffold ships the same two starter docs: docs/glossary.md and
// docs/adr/README.md. They are plain copies with no extract step behind them,
// so this test is the only thing that keeps them from drifting apart.
// docs/development.md is each scaffold's own, so it only has to exist and be linked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

const WORKBENCH = resolve(import.meta.dirname, "..");
// Read from disk, so a scaffold added later is held to the same rule.
const SCAFFOLDS = readdirSync(join(WORKBENCH, "scaffolds"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const DOCS = [
  ["docs", "glossary.md"],
  ["docs", "adr", "README.md"],
];
const DEVELOPMENT = ["docs", "development.md"];

const path = (s, parts) => join(WORKBENCH, "scaffolds", s, ...parts);
const read = (s, parts) => readFileSync(path(s, parts), "utf8").replaceAll("\r\n", "\n");

test("the scaffolds folder holds the six scaffolds this test was written for, or more", () => {
  for (const s of ["csharp-api", "csharp-console", "csharp-layered", "csharp-wpf", "web-react-ts", "web-vite"]) {
    assert.ok(SCAFFOLDS.includes(s), `scaffolds/${s} was not found`);
  }
});

for (const parts of DOCS) {
  const name = parts.join("/");

  test(`every scaffold ships ${name}`, () => {
    for (const s of SCAFFOLDS) assert.ok(existsSync(path(s, parts)), `scaffolds/${s} is missing ${name}`);
  });

  test(`${name} is the same file in every scaffold`, () => {
    const [first, ...rest] = SCAFFOLDS;
    const expected = read(first, parts);
    for (const s of rest) {
      assert.equal(read(s, parts), expected, `scaffolds/${s}/${name} differs from scaffolds/${first}/${name}`);
    }
  });
}

test("every scaffold ships its own docs/development.md, and its README links to it", () => {
  for (const s of SCAFFOLDS) {
    assert.ok(existsSync(path(s, DEVELOPMENT)), `scaffolds/${s} is missing docs/development.md`);
    assert.match(read(s, ["README.md"]), /\]\(docs\/development\.md\)/, `scaffolds/${s}/README.md does not link to docs/development.md`);
  }
});

// Without a LICENSE a published copy is all rights reserved, so every scaffold ships workbench's own.
test("every scaffold ships workbench's LICENSE, and its README links to it", () => {
  const expected = readFileSync(join(WORKBENCH, "LICENSE"), "utf8").replaceAll("\r\n", "\n");
  for (const s of SCAFFOLDS) {
    assert.ok(existsSync(path(s, ["LICENSE"])), `scaffolds/${s} is missing LICENSE`);
    assert.equal(read(s, ["LICENSE"]), expected, `scaffolds/${s}/LICENSE differs from workbench's`);
    assert.match(read(s, ["README.md"]), /\]\(LICENSE\)/, `scaffolds/${s}/README.md does not link to LICENSE`);
  }
});

test("the glossary and the decision records link to each other", () => {
  const [first] = SCAFFOLDS;
  assert.match(read(first, DOCS[0]), /\]\(adr\/\)/, "docs/glossary.md does not link to adr/");
  assert.match(read(first, DOCS[1]), /\]\(\.\.\/glossary\.md\)/, "docs/adr/README.md does not link to ../glossary.md");
});

test("the record template keeps its three sections and its status line", () => {
  const readme = read(SCAFFOLDS[0], DOCS[1]);
  for (const line of ["- Status: Accepted", "## Context", "## Decision", "## Consequences"]) {
    assert.ok(readme.includes(`\n${line}\n`), `docs/adr/README.md lost "${line}" from the template`);
  }
});

// csharp-console is an overlay: init.sh copies its files into a project that
// already exists, so the docs only arrive if the script puts them there. These
// tests run the real script in a temp folder with a stand-in for `dotnet`.
// The probe asks bash to find the script itself: the WSL launcher answers a plain
// `echo`, but it cannot open a Windows path, and then these tests skip.
const INIT = path("csharp-console", ["init.sh"]);
const bashProbe = spawnSync("bash", ["-c", 'test -f "$1" && echo ok', "probe", INIT], { encoding: "utf8" });
const noBash = bashProbe.status === 0 && bashProbe.stdout.trim() === "ok" ? false : "no bash on PATH that can read init.sh";

// A skip is fine on a desk machine, but the Linux leg of CI always has bash, so
// there a skip would hide a broken script.
test("the Linux CI leg has a bash that can run init.sh", { skip: !(process.env.CI && process.platform === "linux") }, () => {
  assert.equal(noBash, false);
});

function runInit(prepare = () => {}) {
  const root = mkdtempSync(join(tmpdir(), "wb-console-init-"));
  const project = join(root, "project");
  const bin = join(root, "bin");
  mkdirSync(project);
  mkdirSync(bin);
  writeFileSync(
    join(project, "Demo.csproj"),
    '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n',
  );
  // init.sh ends with `dotnet build`. The stand-in answers 0 so the test needs no SDK.
  writeFileSync(join(bin, "dotnet"), "#!/usr/bin/env bash\nexit 0\n");
  chmodSync(join(bin, "dotnet"), 0o755);
  try {
    prepare(project);
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }

  // Windows names the variable "Path": reuse the existing key, or the child gets two.
  const pathKey = Object.keys(process.env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
  const env = { ...process.env, [pathKey]: `${bin}${delimiter}${process.env[pathKey] ?? ""}` };
  // init.sh asks git for the repo root. Inside a git hook, GIT_DIR and its kin would answer with workbench's.
  for (const key of Object.keys(env)) if (key.toUpperCase().startsWith("GIT_")) delete env[key];
  const result = spawnSync("bash", [INIT], { cwd: project, env, encoding: "utf8" });
  return { root, project, result };
}

test("csharp-console's init.sh copies both starter docs into a new project, and not its own docs/development.md", { skip: noBash }, () => {
  const { root, project, result } = runInit();
  try {
    assert.equal(result.status, 0, `init.sh failed:\n${result.stdout}\n${result.stderr}`);
    for (const parts of DOCS) {
      const copied = readFileSync(join(project, ...parts), "utf8").replaceAll("\r\n", "\n");
      assert.equal(copied, read("csharp-console", parts), `${parts.join("/")} is not the scaffold's copy`);
    }
    assert.ok(!existsSync(join(project, ...DEVELOPMENT)), "docs/development.md describes the overlay and does not belong in the project");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("csharp-console's init.sh keeps a glossary that is already there and still adds what is missing", { skip: noBash }, () => {
  const { root, project, result } = runInit((dir) => {
    mkdirSync(join(dir, "docs"));
    writeFileSync(join(dir, "docs", "glossary.md"), "# My own glossary\n");
    writeFileSync(join(dir, "docs", "notes.md"), "notes\n");
  });
  try {
    assert.equal(result.status, 0, `init.sh failed:\n${result.stdout}\n${result.stderr}`);
    assert.equal(readFileSync(join(project, "docs", "glossary.md"), "utf8"), "# My own glossary\n");
    assert.equal(readFileSync(join(project, "docs", "notes.md"), "utf8"), "notes\n");
    const index = readFileSync(join(project, "docs", "adr", "README.md"), "utf8").replaceAll("\r\n", "\n");
    assert.equal(index, read("csharp-console", DOCS[1]), "docs/adr/README.md was not added beside the existing glossary");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("csharp-console's init.sh adds the MIT license when only source files and folders are named after one", { skip: noBash }, () => {
  const { root, project, result } = runInit((dir) => {
    for (const name of ["LicenseServer.csproj", "License.cs", "License-Server.csproj"]) writeFileSync(join(dir, name), "");
    mkdirSync(join(dir, "LicenseServer"));
  });
  try {
    assert.equal(result.status, 0, `init.sh failed:\n${result.stdout}\n${result.stderr}`);
    assert.equal(readFileSync(join(project, "LICENSE"), "utf8").replaceAll("\r\n", "\n"), read("csharp-console", ["LICENSE"]));
    assert.match(result.stdout, /Added LICENSE \(MIT\)/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

for (const name of ["LICENSE", "License.md", "LICENCE.txt", "LICENSE.MIT", "LICENSE_1_0.txt", "MIT-LICENSE", "UNLICENSE", "COPYING"]) {
  test(`csharp-console's init.sh leaves an existing ${name} as the only license`, { skip: noBash }, () => {
    const { root, project, result } = runInit((dir) => writeFileSync(join(dir, name), "my own license\n"));
    try {
      assert.equal(result.status, 0, `init.sh failed:\n${result.stdout}\n${result.stderr}`);
      assert.deepEqual(readdirSync(project).filter((file) => /licen[sc]e|copying/i.test(file)), [name]);
      assert.equal(readFileSync(join(project, name), "utf8"), "my own license\n");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test("csharp-console's init.sh adds no license inside a git repo that has one at its root", { skip: noBash }, () => {
  const { root, project, result } = runInit((dir) => {
    const repo = join(dir, "..");
    // Inside a git hook, GIT_DIR and its kin would point this at workbench.
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith("GIT_")));
    assert.equal(spawnSync("git", ["init", "-q"], { cwd: repo, env }).status, 0, "git init failed");
    writeFileSync(join(repo, "COPYING"), "the repo's license\n");
  });
  try {
    assert.equal(result.status, 0, `init.sh failed:\n${result.stdout}\n${result.stderr}`);
    assert.ok(!existsSync(join(project, "LICENSE")), "a second license was added below the repo's own");
    assert.match(result.stdout, /Found \.\.\/COPYING/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("csharp-console's init.sh finds a license in any folder up to the git root, and a LICENSES folder", { skip: noBash }, () => {
  const { root, project, result } = runInit((dir) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith("GIT_")));
    assert.equal(spawnSync("git", ["init", "-q"], { cwd: join(dir, ".."), env }).status, 0, "git init failed");
    mkdirSync(join(dir, "..", "LICENSES"));
  });
  try {
    assert.equal(result.status, 0, `init.sh failed:\n${result.stdout}\n${result.stderr}`);
    assert.ok(!existsSync(join(project, "LICENSE")), "a second license was added below LICENSES/");
    assert.match(result.stdout, /Found \.\.\/LICENSES/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("csharp-console's init.sh finishes the setup when something named docs is in the way", { skip: noBash }, () => {
  const { root, project, result } = runInit((dir) => {
    writeFileSync(join(dir, "docs"), "a file, not a folder\n");
  });
  try {
    assert.equal(result.status, 0, `init.sh failed:\n${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout, /Skipped docs\/glossary\.md/);
    assert.match(result.stdout, /Skipped docs\/adr\/README\.md/);
    assert.equal(readFileSync(join(project, "docs"), "utf8"), "a file, not a folder\n");
    const launch = readFileSync(join(project, ".vscode", "launch.json"), "utf8");
    assert.ok(launch.includes("Demo") && !launch.includes("TemplateProject"), "launch.json still has the placeholder");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("both web scaffolds ship the same DESIGN.md, and it points at the design system's", () => {
  const [a, b] = ["web-vite", "web-react-ts"].map((s) => read(s, ["DESIGN.md"]));
  assert.equal(a, b, "scaffolds/web-vite/DESIGN.md and scaffolds/web-react-ts/DESIGN.md differ");
  assert.match(a, /^# DESIGN\.md\n\nRead `design-system\/DESIGN\.md` first\./);
  for (const s of ["web-vite", "web-react-ts"]) assert.ok(read(s, DEVELOPMENT).includes("DESIGN.md"), `scaffolds/${s}/docs/development.md must point at DESIGN.md`);
});
