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
	colorOf,
	contextElement,
	contrast,
	declaredTokens,
	loadTokens,
	paletteContexts,
	parseColor,
	specificity,
	substitute,
	toHex,
	tokenColor,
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

test("substitute follows var() chains and fallbacks, including fallbacks with commas", () => {
	const map = new Map([
		["--a", "var(--b)"],
		["--b", "#123456"],
		["--rgb", "222 166 72"],
	]);
	assert.equal(substitute("var(--a)", map), "#123456");
	assert.equal(substitute("var(--missing, var(--b))", map), "#123456");
	assert.equal(substitute('var(--missing, "A", sans-serif)', map), '"A", sans-serif');
	assert.equal(substitute("rgb(var(--rgb) / 16%)", map), "rgb(222 166 72 / 16%)");
	assert.throws(() => substitute("var(--missing)", map), /--missing is not defined/);
	assert.throws(() => substitute("var(--x)", new Map([["--x", "var(--y)"], ["--y", "var(--x)"]])), /cycle/);
});

test("parseColor reads hex in every length and case, rgb() with channel alpha, and named black and white", () => {
	assert.deepEqual(parseColor("#FFAA00"), [255, 170, 0, 1]);
	assert.deepEqual(parseColor("#fa0"), [255, 170, 0, 1]);
	assert.equal(toHex(parseColor("#ffaa0080")), "#ffaa0080");
	assert.deepEqual(parseColor("rgb(222 166 72)"), [222, 166, 72, 1]);
	assert.deepEqual(parseColor("rgb(222 166 72 / 16%)"), [222, 166, 72, 0.16]);
	assert.deepEqual(parseColor("rgba(255, 255, 255, 0.06)"), [255, 255, 255, 0.06]);
	assert.deepEqual(parseColor("black"), [0, 0, 0, 1]);
	for (const notColor of ["222 166 72", "600", "0.25rem", "999px", '"Sora", sans-serif', "0 1px 2px rgba(0, 0, 0, 0.16)", "cubic-bezier(0.2, 0.8, 0.2, 1)"]) {
		assert.equal(parseColor(notColor), null, notColor);
	}
});

test("color-mix in srgb computes like the browser, with black and a second percentage", () => {
	assert.deepEqual(parseColor("color-mix(in srgb, rgb(134 90 18) 84%, black)"), [113, 76, 15, 1]);
	assert.deepEqual(parseColor("color-mix(in srgb, #000000 25%, #ffffff 75%)"), [191, 191, 191, 1]);
	const map = new Map([["--accent-strong", "rgb(var(--s))"], ["--s", "134 90 18"]]);
	assert.equal(toHex(colorOf("color-mix(in srgb, var(--accent-strong) 84%, black)", map)), "#714c0f");
});

test("toHex is lowercase and adds alpha only below 1", () => {
	assert.equal(toHex([222, 166, 72, 1]), "#dea648");
	assert.equal(toHex([222, 166, 72, 0.16]), "#dea64829");
	assert.equal(toHex(colorOf("rgba(255, 255, 255, 0.06)")), "#ffffff0f");
});

test("tokenColor and contrast refuse what they cannot answer", () => {
	const map = new Map([["--size", "1rem"], ["--wash", "rgb(0 0 0 / 50%)"], ["--ink", "#000000"]]);
	assert.throws(() => tokenColor(map, "--nope"), /--nope is not defined/);
	assert.throws(() => tokenColor(map, "--size"), /--size is not a color/);
	assert.throws(() => contrast(tokenColor(map, "--wash"), tokenColor(map, "--ink")), /opaque/);
	assert.equal(contrast([255, 255, 255], [0, 0, 0]).toFixed(1), "21.0");
});

const TOKENS = loadTokens();
const CONTEXTS = paletteContexts(TOKENS);

test("the CSS gives 9 palettes and 3 type skins, so 18 palette contexts", () => {
	assert.deepEqual(TOKENS.names.palettes, ["default", "daily", "ignite", "gold", "wend", "kenaz", "tidsro", "hugin", "classic"]);
	assert.deepEqual(TOKENS.names.typeskins, ["fraunces", "instrument", "nordic"]);
	assert.equal(CONTEXTS.length, 18);
});

test('data-palette="default" resolves to the same tokens as no data-palette, in both themes', () => {
	for (const theme of [null, "light"]) {
		const absent = declaredTokens(TOKENS, { theme, palette: null, typeskin: null });
		const named = declaredTokens(TOKENS, { theme, palette: "default", typeskin: null });
		assert.deepEqual(Object.fromEntries(named), Object.fromEntries(absent), theme ?? "dark");
	}
});

test("body.light repeats its target in every token file", () => {
	assert.deepEqual(aliasMismatches(TOKENS.rules), []);
});

test("kenaz light keeps the root light surfaces and its own light accent", () => {
	const { map } = CONTEXTS.find((c) => c.label === "kenaz light");
	assert.equal(toHex(tokenColor(map, "--page-bg")), "#f7f8f9");
	assert.equal(toHex(tokenColor(map, "--card-bg")), "#ffffff");
	assert.equal(toHex(tokenColor(map, "--accent")), "#5f7890");
});

const PAIRS = [
	["--text", "--page-bg", 4.5],
	["--text", "--card-bg", 4.5],
	["--text-muted", "--page-bg", 4.5],
	["--text-muted", "--card-bg", 4.5],
	["--accent-strong", "--page-bg", 4.5],
	["--accent-strong", "--card-bg", 4.5],
	["--on-accent", "--accent-solid", 4.5],
	["--on-accent", "--accent-solid-strong", 4.5],
	["--accent", "--page-bg", 3],
	["--control-border", "--page-bg", 3],
	["--control-border", "--surface-2", 3],
	// Raised surfaces: a form inside a card or panel, a hover or toast on --elevated-bg.
	["--accent", "--card-bg", 3],
	["--control-border", "--card-bg", 3],
	["--control-border", "--elevated-bg", 3],
	["--accent-strong", "--elevated-bg", 4.5],
	// --text-faint is small help text on the page, cards and fields, never on raised surfaces.
	["--text-faint", "--page-bg", 4.5],
	["--text-faint", "--card-bg", 4.5],
	["--text-faint", "--surface-2", 4.5],
];

test("every palette and theme clears the contrast pairs DESIGN.md promises", () => {
	const failures = [];
	for (const { label, map } of CONTEXTS) {
		for (const [fg, bg, floor] of PAIRS) {
			const c = contrast(tokenColor(map, fg), tokenColor(map, bg));
			if (c < floor) failures.push(`${label}: ${fg} on ${bg} is ${c.toFixed(2)}:1 (needs ${floor})`);
		}
	}
	assert.deepEqual(failures, []);
});
