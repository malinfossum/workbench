// tools/scaffold-docs.test.mjs
// Every scaffold ships the same two starter docs: docs/glossary.md and
// docs/adr/README.md. They are plain copies with no extract step behind them,
// so this test is the only thing that keeps the six from drifting apart.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const WORKBENCH = resolve(import.meta.dirname, "..");
const SCAFFOLDS = ["csharp-api", "csharp-console", "csharp-layered", "csharp-wpf", "web-react-ts", "web-vite"];
const DOCS = [
  ["docs", "glossary.md"],
  ["docs", "adr", "README.md"],
];

const path = (s, parts) => join(WORKBENCH, "scaffolds", s, ...parts);
const read = (s, parts) => readFileSync(path(s, parts), "utf8").replaceAll("\r\n", "\n");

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

test("csharp-console's init.sh copies the docs folder, and only when the project has none", () => {
  const init = readFileSync(path("csharp-console", ["init.sh"]), "utf8").replaceAll("\r\n", "\n");
  const guarded = 'if [ ! -e docs ]; then\n    cp -r "$TEMPLATE_DIR/docs" .\nfi\n';
  assert.ok(init.includes(guarded), "init.sh does not copy docs/ behind an exists check");
});
