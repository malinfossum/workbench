import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { extract } from "./extract.mjs";

const WORKBENCH = resolve(import.meta.dirname, "..");

// Every scaffold folder that bundles a library copy. A library bump without a
// re-sync of each of these must fail CI, not ship silently.
const BUNDLES = {
  "design-system": [["web-vite", "."], ["web-react-ts", "."]],
  i18n: [["web-vite", "."], ["web-react-ts", "."]],
  "layout-audit": [["web-react-ts", "e2e"], ["web-vite", "tests/e2e"]],
};

for (const [library, targets] of Object.entries(BUNDLES)) {
  for (const [scaffold, dir] of targets) {
    const target = join("scaffolds", scaffold, dir).replaceAll("\\", "/");
    test(`${target} bundles the current ${library}`, () => {
      const r = extract({
        libraryName: library,
        workbenchRoot: WORKBENCH,
        targetDir: join(WORKBENCH, target),
        check: true,
      });
      assert.equal(
        r.status,
        "current",
        `${target}/${library} is ${r.status}. Re-run: node tools/extract.mjs ${library} ${target}`,
      );
    });
    // Without a current hash record, every project made from the scaffold halts on its first upgrade.
    test(`${target}/${library} ships a current hash record`, () => {
      const fresh = mkdtempSync(join(tmpdir(), "wb-lock-"));
      try {
        extract({ libraryName: library, workbenchRoot: WORKBENCH, targetDir: fresh });
        const lock = (dir) => JSON.parse(readFileSync(join(dir, library, "extract-lock.json"), "utf8"));
        const [have, want] = [lock(join(WORKBENCH, target)), lock(fresh)];
        // extract keeps an edited file the library dropped, and its record entry, so a re-run can't fix that.
        const leftovers = Object.keys(have.files ?? {}).filter((key) => !Object.hasOwn(want.files, key));
        assert.deepEqual(have, want, leftovers.length
          ? `${target}/${library} still holds edited files the library no longer ships: ${leftovers.join(", ")}. Delete them, then re-run: node tools/extract.mjs ${library} ${target}`
          : `${target}/${library}/extract-lock.json is missing or stale. Re-run: node tools/extract.mjs ${library} ${target}`);
      } finally {
        rmSync(fresh, { recursive: true, force: true });
      }
    });
  }
}

// The Modern Web Guidance skill is vendored into both web scaffolds by its own
// installer, not by extract. Both copies and their lock must stay identical, so
// an update re-run in one scaffold only fails CI instead of drifting.
const SKILL_SCAFFOLDS = ["web-vite", "web-react-ts"];
const SKILL_FILES = [".claude/skills/modern-web-guidance", "skills-lock.json", ".claude/settings.json"];

function listFiles(root) {
  if (!statSync(root).isDirectory()) return [""];
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(root, join(e.parentPath, e.name)).replaceAll("\\", "/"))
    .sort();
}

test("both web scaffolds vendor the same Modern Web Guidance skill", () => {
  const [a, b] = SKILL_SCAFFOLDS.map((s) => join(WORKBENCH, "scaffolds", s));
  for (const item of SKILL_FILES) {
    const filesA = listFiles(join(a, item));
    assert.deepEqual(listFiles(join(b, item)), filesA, `${item}: file lists differ`);
    assert.ok(filesA.length > 0, `${item} is empty`);
    for (const f of filesA) {
      assert.equal(
        readFileSync(join(b, item, f), "utf8").replaceAll("\r\n", "\n"),
        readFileSync(join(a, item, f), "utf8").replaceAll("\r\n", "\n"),
        `${item}/${f} differs. Re-run the install command from the scaffold's docs/development.md in both scaffolds.`,
      );
    }
  }
});
