// tools/design-md.test.mjs
// The DESIGN.md generator and the one cascade model behind it.
// Spec: docs/specs/2026-12-11-design-md.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { JSDOM } from "jsdom";
import {
	aliasMismatches,
	contextElement,
	declaredTokens,
	loadTokens,
	specificity,
} from "./design-md.mjs";

// Writes files into a fresh temp dir and returns the path of its index.css.
function fixture(files) {
	const dir = mkdtempSync(join(tmpdir(), "design-md-"));
	for (const [name, text] of Object.entries(files)) {
		mkdirSync(dirname(join(dir, name)), { recursive: true });
		writeFileSync(join(dir, name), text);
	}
	return join(dir, "index.css");
}
const tokensOf = (css) => loadTokens(fixture({ "index.css": css }));
const valueIn = (tokens, ctx, name) => declaredTokens(tokens, { theme: null, palette: null, typeskin: null, ...ctx }).get(name);

test("specificity follows the CSS rules, :not() counts its argument", () => {
	for (const [selector, expected] of [
		[":root", [0, 1, 0]],
		["html:not([data-palette])", [0, 1, 1]],
		[':root[data-theme="light"]', [0, 2, 0]],
		['[data-theme="light"][data-palette="kenaz"]', [0, 2, 0]],
		['html[data-theme="light"]:not([data-palette])', [0, 2, 1]],
		['[data-palette="ignite"] h4', [0, 1, 1]],
		["body.light", [0, 1, 1]],
		[":where(.a) b", [0, 0, 1]],
		["#id .a b", [1, 1, 1]],
	]) {
		assert.deepEqual(specificity(selector), expected, selector);
	}
});

test("html:not([x]) beats :root even when :root comes later", () => {
	const t = tokensOf("html:not([data-palette]) { --a: #111111; }\n:root { --a: #222222; }\n");
	assert.equal(valueIn(t, {}, "--a"), "#111111");
});

test("each selector in a comma list is scored on its own", () => {
	const t = tokensOf('[data-palette="x"], html:not([data-palette]) { --a: #111111; }\n:root { --a: #222222; }\n');
	assert.equal(valueIn(t, {}, "--a"), "#111111", "no palette: html:not() (0,1,1) beats :root");
	assert.equal(valueIn(t, { palette: "x" }, "--a"), "#222222", 'palette x: [data-palette="x"] (0,1,0) ties :root, which comes later');
});

test("attribute order in a compound selector does not change the context", () => {
	const t = tokensOf(':root { --a: #000000; --b: #000000; }\n[data-palette="x"][data-theme="light"] { --a: #111111; }\n[data-theme="light"][data-palette="x"] { --b: #222222; }\n');
	assert.equal(valueIn(t, { palette: "x", theme: "light" }, "--a"), "#111111");
	assert.equal(valueIn(t, { palette: "x", theme: "light" }, "--b"), "#222222");
});

test("a detached <html> never matches :root, so contexts live on the document element", () => {
	const detached = new JSDOM("").window.document.createElement("html");
	assert.equal(detached.matches(":root"), false);
	assert.equal(contextElement({}).matches(":root"), true);
	assert.equal(contextElement({ palette: "x" }).matches('[data-palette="x"]'), true);
	assert.equal(contextElement({}).matches("[data-palette]"), false, "attributes from the previous context are cleared");
});

test("import order is cascade order between equal-specificity blocks", () => {
	const files = (first, second) => ({
		"index.css": `@import "./${first}.css";\n@import "./${second}.css";\n`,
		"a.css": '[data-palette="p"] { --a: #aaaaaa; }\n',
		"b.css": '[data-palette="p"] { --a: #bbbbbb; }\n',
	});
	assert.equal(valueIn(loadTokens(fixture(files("a", "b"))), { palette: "p" }, "--a"), "#bbbbbb");
	assert.equal(valueIn(loadTokens(fixture(files("b", "a"))), { palette: "p" }, "--a"), "#aaaaaa");
});

test("comments are stripped and line numbers survive them", () => {
	const t = tokensOf(":root { --a: #111111; /* --a: #999999; */ }\n/* { --b: red } */\n");
	assert.equal(valueIn(t, {}, "--a"), "#111111");
	assert.equal(valueIn(t, {}, "--b"), undefined);
	assert.throws(() => tokensOf("/* one\ntwo\nthree */\n@media (min-width: 1px) { :root { --a: #111111; } }\n"), /index\.css:4: @media holds a custom property/);
});

test("@font-face is skipped, @media without tokens is skipped, @media with a token stops the run", () => {
	const t = tokensOf('@font-face { font-family: "X"; src: url(x.woff2); }\n:root { --a: #111111; }\n@media (prefers-reduced-motion: reduce) { * { animation: none; } }\n');
	assert.equal(valueIn(t, {}, "--a"), "#111111");
	assert.throws(() => tokensOf(":root { --a: #111111; }\n@supports (color: red) { :root { --a: #222222; } }\n"), /index\.css:2: @supports holds a custom property/);
});

test("body.light is an alias: skipped by the resolver, and it must repeat its target", () => {
	const together = tokensOf(':root { --a: #000000; }\n:root[data-theme="light"],\nbody.light { --a: #111111; }\n');
	assert.equal(valueIn(together, { theme: "light" }, "--a"), "#111111");
	assert.deepEqual(aliasMismatches(together.rules), []);
	const apart = tokensOf(':root { --a: #000000; }\n:root[data-theme="light"] { --a: #111111; }\nbody.light { --a: #222222; }\n');
	assert.equal(aliasMismatches(apart.rules).length, 1);
	assert.match(aliasMismatches(apart.rules)[0], /index\.css:3: body\.light/);
});

test("a selector that sets a token but matches no context stops the run with file and line", () => {
	assert.throws(() => tokensOf(":root { --a: #111111; }\n.card { --b: #222222; }\n"), /index\.css:2: "\.card" sets custom properties/);
});

test("a selector that matches no context and sets no token becomes an element note", () => {
	const t = tokensOf(':root { --a: #111111; }\n[data-palette="p"] { --a: #222222; }\n[data-palette="p"] h4,\n[data-palette="p"] b { font-family: serif; }\n');
	assert.equal(t.notes.length, 1);
	assert.equal(t.notes[0].scope, "p");
	assert.deepEqual(t.notes[0].selectors, ['[data-palette="p"] h4', '[data-palette="p"] b']);
	assert.deepEqual(t.notes[0].decls, [["font-family", "serif"]]);
});

test("palette and type-skin names come from the CSS, default first", () => {
	const t = tokensOf(':root { --a: #000000; }\n[data-palette="q"] { --a: #111111; }\n[data-palette="default"] { --a: #222222; }\n[data-typeskin="s"] { --f: serif; }\n');
	assert.deepEqual(t.names, { palettes: ["default", "q"], typeskins: ["s"] });
	assert.deepEqual([...t.order.keys()], ["--a", "--f"]);
});
