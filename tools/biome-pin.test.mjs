// tools/biome-pin.test.mjs
// Biome reports a config error when the CLI version differs from the $schema version in biome.json,
// so each web scaffold pins @biomejs/biome exactly, to the version its schema names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (...p) => JSON.parse(readFileSync(join(ROOT, ...p), "utf8"));

for (const name of ["web-vite", "web-react-ts"]) {
	test(`${name}: @biomejs/biome is pinned exactly to the biome.json schema version`, () => {
		const schema = readJson("scaffolds", name, "biome.json").$schema;
		const schemaVersion = schema.match(/schemas\/(\d+\.\d+\.\d+)\/schema\.json$/)?.[1];
		assert.ok(schemaVersion, `biome.json $schema has no version: ${schema}`);

		const pkg = readJson("scaffolds", name, "package.json");
		assert.equal(pkg.devDependencies["@biomejs/biome"], schemaVersion, "package.json pin");

		const lock = readJson("scaffolds", name, "package-lock.json");
		assert.equal(lock.packages[""].devDependencies["@biomejs/biome"], schemaVersion, "lockfile root entry");
		assert.equal(lock.packages["node_modules/@biomejs/biome"].version, schemaVersion, "installed version");
	});
}
