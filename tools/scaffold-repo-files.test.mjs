// tools/scaffold-repo-files.test.mjs
// Repo-level files every copy of a scaffold inherits: .gitattributes (line endings) and .gitleaksignore
// (known gitleaks false positives). Read from disk, so a scaffold added later is held to the same rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const SCAFFOLDS = readdirSync(join(ROOT, "scaffolds"), { withFileTypes: true })
	.filter((d) => d.isDirectory())
	.map((d) => d.name);
const WEB = SCAFFOLDS.filter((s) => existsSync(join(ROOT, "scaffolds", s, "biome.json")));
const CSHARP = SCAFFOLDS.filter((s) => s.startsWith("csharp-"));
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8").replaceAll("\r\n", "\n");
const entries = (text) =>
	text
		.split("\n")
		.map((l) => l.trim())
		.filter((l) => l && !l.startsWith("#"));

// Asks git what a fresh repo holding only this .gitattributes would do with each path, which is the
// situation of a new project copied from the scaffold. Returns { path: { text, eol } }.
// Every GIT_* variable is dropped: inside a git hook, GIT_DIR and its kin would point both calls at workbench.
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith("GIT_")));
function attributesInFreshRepo(gitattributes, paths) {
	const dir = mkdtempSync(join(tmpdir(), "workbench-attr-"));
	try {
		execFileSync("git", ["init", "-q"], { cwd: dir, env: gitEnv });
		copyFileSync(gitattributes, join(dir, ".gitattributes"));
		const out = execFileSync("git", ["check-attr", "text", "eol", "--", ...paths], { cwd: dir, env: gitEnv, encoding: "utf8" });
		const result = {};
		for (const line of out.trim().split("\n")) {
			const [path, attr, value] = line.split(": ");
			result[path] ??= {};
			result[path][attr] = value;
		}
		return result;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test("the scaffolds folder holds the web and C# scaffolds this test was written for", () => {
	for (const s of ["web-vite", "web-react-ts"]) assert.ok(WEB.includes(s), `${s} is not detected as a web scaffold`);
	for (const s of ["csharp-api", "csharp-console", "csharp-layered", "csharp-wpf"]) {
		assert.ok(CSHARP.includes(s), `${s} is not detected as a C# scaffold`);
	}
});

// With core.autocrlf=true, a copy without this file checks web files out CRLF and Biome format:check fails.
for (const s of WEB) {
	test(`${s}: .gitattributes checks every text file out LF, whatever core.autocrlf says`, () => {
		const file = join(ROOT, "scaffolds", s, ".gitattributes");
		assert.ok(existsSync(file), `scaffolds/${s} ships no .gitattributes`);
		const paths = ["src/main.ts", "src/app.css", "package.json", "README.md", ".gitignore", "LICENSE", ".github/workflows/ci.yml"];
		const attrs = attributesInFreshRepo(file, paths);
		for (const p of paths) {
			assert.equal(attrs[p]?.text, "auto", `${p}: text should be auto, so binaries are detected`);
			assert.equal(attrs[p]?.eol, "lf", `${p}: eol should be lf`);
		}
	});
}

// C# sources stay CRLF on every OS: .editorconfig says crlf and Ward runs dotnet format on Linux.
test("the C# scaffolds ship one identical .gitattributes", () => {
	const [first, ...rest] = CSHARP;
	const expected = read("scaffolds", first, ".gitattributes");
	for (const s of rest) {
		assert.equal(read("scaffolds", s, ".gitattributes"), expected, `scaffolds/${s}/.gitattributes differs from scaffolds/${first}/.gitattributes`);
	}
});

for (const s of CSHARP) {
	test(`${s}: .gitattributes keeps .cs files CRLF and shell scripts LF`, () => {
		const attrs = attributesInFreshRepo(join(ROOT, "scaffolds", s, ".gitattributes"), ["App/Program.cs", "init.sh"]);
		assert.equal(attrs["App/Program.cs"]?.eol, "crlf", ".cs files must check out CRLF");
		assert.equal(attrs["init.sh"]?.eol, "lf", "shell scripts must check out LF");
	});
}

// The vendored guide passes a WebCrypto algorithm name to supports('encapsulateKey', ...), which gitleaks
// reads as a generic API key. The fingerprints are line numbers, so derive the flagged lines from the guide:
// a re-vendor that moves them fails here. The pre-commit hook scans added lines only, so it stays silent
// when they just shift. This tracks only the known call shape: after a re-vendor, run `gitleaks dir` over
// each web scaffold too. Only fingerprints are printed, never the lines.
const GUIDE = ".claude/skills/modern-web-guidance/guides/security/client-side-encryption.md";
// Composed from parts, or gitleaks flags this file too.
const ALGORITHM = "MLKEM768" + "-X25519";
const FLAGGED = new RegExp(`encapsulateKey['"\`]\\s*,\\s*['"\`]${ALGORITHM}['"\`]`);
const flaggedLines = (s) =>
	read("scaffolds", s, GUIDE)
		.split("\n")
		.flatMap((line, i) => (FLAGGED.test(line) ? [i + 1] : []));
const VENDORS_GUIDE = WEB.filter((s) => existsSync(join(ROOT, "scaffolds", s, GUIDE)));

test("both web scaffolds vendor the client-side encryption guide", () => {
	assert.deepEqual(VENDORS_GUIDE, WEB);
});

for (const s of VENDORS_GUIDE) {
	test(`${s}: .gitleaksignore holds exactly the guide's false-positive fingerprints`, () => {
		const lines = flaggedLines(s);
		assert.ok(lines.length > 0, "the guide no longer has the flagged lines; drop the fingerprints");
		const expected = lines.map((n) => `${GUIDE}:generic-api-key:${n}`);
		assert.ok(existsSync(join(ROOT, "scaffolds", s, ".gitleaksignore")), `scaffolds/${s} ships no .gitleaksignore`);
		assert.deepEqual(entries(read("scaffolds", s, ".gitleaksignore")), expected);
	});
}

test("the workbench root .gitleaksignore holds every scaffold's fingerprints with the scaffold path", () => {
	const expected = VENDORS_GUIDE.flatMap((s) => entries(read("scaffolds", s, ".gitleaksignore")).map((e) => `scaffolds/${s}/${e}`));
	assert.deepEqual(entries(read(".gitleaksignore")), expected);
});
