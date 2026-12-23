// tools/design-md.test.mjs
// The DESIGN.md generator and the one cascade model behind it.
// Spec: docs/specs/2026-12-11-design-md.md.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { JSDOM } from "jsdom";
import {
	DEFAULTS,
	DS,
	SECTIONS,
	aliasMismatches,
	colorOf,
	contextElement,
	contrast,
	declaredTokens,
	generate,
	loadTokens,
	paletteContexts,
	parseColor,
	readText,
	specificity,
	substitute,
	toHex,
	tokenColor,
} from "./design-md.mjs";

// Every temp dir lives under one folder, removed after the run even when a test fails.
const TMP = mkdtempSync(join(tmpdir(), "design-md-"));
after(() => rmSync(TMP, { recursive: true, force: true, maxRetries: 3 }));

// Writes files into a fresh temp dir and returns the path of its index.css.
function fixture(files) {
	const dir = mkdtempSync(join(TMP, "fixture-"));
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

test("parseColor returns null for a channel it cannot read, so the contrast guard cannot pass on NaN", () => {
	assert.equal(parseColor("rgb(50% 20% 10%)"), null);
});

test("color-mix in srgb computes like the browser, with black and a second percentage", () => {
	assert.deepEqual(parseColor("color-mix(in srgb, rgb(134 90 18) 84%, black)"), [113, 76, 15, 1]);
	assert.deepEqual(parseColor("color-mix(in srgb, #000000 25%, #ffffff 75%)"), [191, 191, 191, 1]);
	const map = new Map([["--accent-strong", "rgb(var(--s))"], ["--s", "134 90 18"]]);
	assert.equal(toHex(colorOf("color-mix(in srgb, var(--accent-strong) 84%, black)", map)), "#714c0f");
});

test("color-mix premultiplies alpha and scales by a percentage sum under 100%, like the browser", () => {
	// A wash toward transparent keeps the color's own channels, not a blend with black.
	assert.deepEqual(parseColor("color-mix(in srgb, #dea648 20%, transparent)"), [222, 166, 72, 0.2]);
	// 40% + 40% normalizes to an even mix and multiplies the alpha by the 0.8 sum.
	assert.deepEqual(parseColor("color-mix(in srgb, #000000 40%, #ffffff 40%)"), [128, 128, 128, 0.8]);
	assert.equal(parseColor("color-mix(in srgb, #000000 0%, #ffffff 0%)"), null);
	// Decimal percentages that sum to 100% stay opaque despite float drift.
	assert.equal(parseColor("color-mix(in srgb, #000000 7.7%, #ffffff 92.3%)")[3], 1);
	// A percentage over 100% is invalid in CSS, so the browser drops the declaration.
	assert.equal(parseColor("color-mix(in srgb, #000000 150%, #ffffff)"), null);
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

test("the CSS gives 10 palettes and 3 type skins, so 20 palette contexts", () => {
	assert.deepEqual(TOKENS.names.palettes, ["default", "daily", "ignite", "gold", "wend", "kenaz", "tidsro", "hugin", "classic", "graphite"]);
	assert.deepEqual(TOKENS.names.typeskins, ["fraunces", "instrument", "nordic"]);
	assert.equal(CONTEXTS.length, 20);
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
	["--text", "--elevated-bg", 4.5],
	["--text-muted", "--elevated-bg", 4.5],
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
			if (!(c >= floor)) failures.push(`${label}: ${fg} on ${bg} is ${c.toFixed(2)}:1 (needs ${floor})`);
		}
	}
	assert.deepEqual(failures, []);
});

const MARKERS = ["tokens:surface-roles", "tokens:palettes", "tokens:element-notes", "tokens:typography", "tokens:typeskins", "tokens:spacing", "tokens:shadows", "tokens:radius", "tokens:motion", "include:docs/rules.md"];

// A source with every section and every marker, on the real tokens.
function miniSource({ markers = MARKERS, extra = [] } = {}) {
	const dir = mkdtempSync(join(TMP, "src-"));
	mkdirSync(join(dir, "docs"));
	writeFileSync(join(dir, "docs", "rules.md"), "# Rules\n\nIntro.\n\n## Buttons\n\n- **Do:** fill with `var(--accent-solid)`.\n");
	const body = SECTIONS.flatMap((s, i) => [`## ${s}`, "", ...(i === 0 ? markers.map((m) => `<!-- ${m} -->`) : []), ""]);
	writeFileSync(join(dir, "source.md"), ["<!-- design-md", "name: Test system", "description: A fixture.", "-->", "", ...body, ...extra].join("\n"));
	return join(dir, "source.md");
}
const lastLine = (file) => readText(file).split("\n").length;

test("front matter: the default identity in dark, in the format's keys", () => {
	const lines = generate({ source: miniSource() }).split("\n");
	assert.equal(lines[0], "---");
	// The scaffold copies carry this line too, so it names workbench, where the source and the script live.
	assert.equal(lines[1], "# Generated in workbench from libraries/design-system/design-md.source.md. Edit it there and run npm run design-md.");
	const end = lines.indexOf("---", 1);
	const yaml = lines.slice(1, end);
	assert.deepEqual(yaml.filter((l) => /^[a-z]+:/.test(l)).map((l) => l.split(":")[0]), ["version", "name", "description", "colors", "typography", "rounded", "spacing", "motion"]);
	assert.ok(yaml.includes('  accent: "#dea648"'));
	assert.ok(yaml.includes('  line: "#ffffff0f"'));
	assert.ok(!yaml.some((l) => /-rgb:/.test(l)), "channel tokens are inputs, not colors");
	assert.ok(yaml.includes("    fontFamily: '\"Sora\", \"Figtree\", sans-serif'"));
	assert.ok(yaml.includes('    fontSize: "clamp(2.5rem, 1.75rem + 3vw, 3.75rem)"'));
	assert.ok(yaml.includes("    fontWeight: 600"));
	assert.ok(yaml.includes('  radius-md: "0.5rem"'));
	assert.ok(yaml.includes('  duration-base: "180ms"'));
});

test("body: every marker is replaced, the palette table has 20 rows, the include drops its H1 and steps headings down", () => {
	const text = generate({ source: miniSource() });
	assert.ok(!text.includes("<!-- tokens:") && !text.includes("<!-- include:"));
	const paletteRows = text.split("\n").filter((l) => /^\| `[a-z]+` \| (dark|light) \|/.test(l));
	assert.equal(paletteRows.length, 20);
	assert.match(paletteRows[0], /^\| `default` \| dark \| `#000000` \|/);
	assert.ok(text.includes("### Buttons"));
	assert.ok(!text.includes("# Rules"));
	assert.match(text, /\| `--card-bg` \| `--surface-3` `#14110d` \| `--surface-2` `#ffffff` \|/);
});

test("a marker line with trailing spaces is still a marker", () => {
	const src = miniSource({ markers: MARKERS.filter((m) => m !== "tokens:radius"), extra: ["<!-- tokens:radius -->   "] });
	assert.match(generate({ source: src }), /\| `--radius-md` \| `0\.5rem` \|/);
});

test("source errors name the source line", () => {
	const twice = miniSource({ extra: ["<!-- tokens:radius -->"] });
	assert.throws(() => generate({ source: twice }), new RegExp(`source\\.md:${lastLine(twice)}: marker tokens:radius is used twice`));
	// An indented marker is still a marker, not a literal comment copied into DESIGN.md.
	const indented = miniSource({ extra: ["  <!-- tokens:radius -->"] });
	assert.throws(() => generate({ source: indented }), new RegExp(`source\\.md:${lastLine(indented)}: marker tokens:radius is used twice`));
	const unknown = miniSource({ extra: ["<!-- tokens:nope -->"] });
	assert.throws(() => generate({ source: unknown }), new RegExp(`source\\.md:${lastLine(unknown)}: unknown marker`));
	assert.throws(() => generate({ source: miniSource({ markers: MARKERS.filter((m) => m !== "tokens:motion") }) }), /markers never used: motion/);
	const badToken = miniSource({ extra: ["Paint with `--nope` or `var(--also-nope)`. Run `node tools/design-md.mjs --check`."] });
	assert.throws(() => generate({ source: badToken }), new RegExp(`source\\.md:${lastLine(badToken)}: --nope is not a token`));
});

test("a token tree with no named palettes and no type skins still generates", () => {
	const dir = mkdtempSync(join(TMP, "own-"));
	cpSync(join(DS, "tokens"), join(dir, "tokens"), { recursive: true });
	writeFileSync(join(dir, "tokens", "palettes", "index.css"), "");
	const text = generate({ entry: join(dir, "tokens", "index.css"), source: miniSource() });
	assert.equal(text.split("\n").filter((l) => /^\| `[a-z]+` \| (dark|light) \|/.test(l)).length, 2);
	assert.ok(text.includes("This project has no type skins."));
	assert.ok(text.includes("No palette styles elements directly."));
});

test("the CLI writes, --check passes when current and exits 1 after a one-character change", () => {
	const src = miniSource();
	const out = join(dirname(src), "DESIGN.md");
	const run = (...args) => spawnSync(process.execPath, ["tools/design-md.mjs", "--source", src, "--out", out, ...args], { cwd: join(DS, "..", ".."), encoding: "utf8" });
	assert.equal(run().status, 0);
	assert.equal(run("--check").status, 0);
	writeFileSync(out, readFileSync(out, "utf8").replace('"#dea648"', '"#dea649"'));
	const stale = run("--check");
	assert.equal(stale.status, 1);
	assert.match(stale.stderr, /stale\. Run npm run design-md/);
});

// Tokens that DESIGN.md leaves out on purpose: channel inputs and Wend's gradient stops.
const NOT_SHOWN = [/-rgb$/, /^--wend-/];

test("DESIGN.md is current", () => {
	assert.ok(readText(DEFAULTS.out) === generate(), "libraries/design-system/DESIGN.md is stale: run npm run design-md");
});

test("DESIGN.md has the format's shape", () => {
	const lines = readText(DEFAULTS.out).split("\n");
	assert.equal(lines[0], "---");
	const end = lines.indexOf("---", 1);
	assert.deepEqual(lines.slice(1, end).filter((l) => /^[a-z]+:/.test(l)).map((l) => l.split(":")[0]), ["version", "name", "description", "colors", "typography", "rounded", "spacing", "motion"]);
	for (const l of lines.slice(lines.indexOf("colors:") + 1, lines.indexOf("typography:"))) {
		assert.match(l, /^ {2}[a-z0-9-]+: "#[0-9a-f]{6}([0-9a-f]{2})?"$/);
	}
	assert.deepEqual(lines.slice(end).filter((l) => l.startsWith("## ")).map((l) => l.slice(3)), SECTIONS);
});

// The never-used check covers only tokens: markers, so this catches a dropped include line.
test("DESIGN.md carries every component rule", () => {
	const text = readText(DEFAULTS.out);
	const at = text.indexOf("\n## Components\n");
	assert.ok(at !== -1, "DESIGN.md has no ## Components section");
	const rules = readText(join(DS, "docs", "component-rules.md")).split("\n").filter((l) => l.startsWith("## "));
	assert.ok(rules.length > 0, "docs/component-rules.md has no ## headings");
	for (const h of rules) assert.ok(text.slice(at).includes(`\n#${h}\n`), `DESIGN.md ## Components is missing "${h.slice(3)}" from docs/component-rules.md`);
});

test("the source states the three rules DESIGN.md exists to carry", () => {
	const source = readText(DEFAULTS.source);
	for (const phrase of ["`--accent` is for UI parts", "`--text-faint` never sits on raised surfaces", "never write `outline: none`"]) {
		assert.ok(source.includes(phrase), `design-md.source.md must say: ${phrase}`);
	}
});

test("every token is shown in DESIGN.md or hidden on purpose", () => {
	const text = readText(DEFAULTS.out);
	const shown = new Set([...text.matchAll(/--[a-z0-9-]+/g)].map((m) => m[0]));
	for (const m of text.split(/^---$/m)[1].matchAll(/^ {2}([a-z0-9-]+):/gm)) shown.add(`--${m[1]}`);
	const missing = [...TOKENS.order.keys()].filter((n) => !shown.has(n) && !NOT_SHOWN.some((re) => re.test(n)));
	assert.deepEqual(missing, [], "show these in DESIGN.md or add them to NOT_SHOWN");
});

test("CRLF sources give byte-identical output", () => {
	const dir = mkdtempSync(join(TMP, "crlf-"));
	for (const sub of ["tokens", "base", "primitives", "docs"]) cpSync(join(DS, sub), join(dir, sub), { recursive: true });
	cpSync(DEFAULTS.source, join(dir, "design-md.source.md"));
	const crlf = (d) => {
		for (const e of readdirSync(d, { withFileTypes: true })) {
			const p = join(d, e.name);
			if (e.isDirectory()) crlf(p);
			else if (/\.(css|md)$/.test(e.name)) writeFileSync(p, readFileSync(p, "utf8").replaceAll("\r\n", "\n").replaceAll("\n", "\r\n"));
		}
	};
	crlf(dir);
	const opts = { entry: join(dir, "tokens", "index.css"), base: join(dir, "base", "base.css"), primitives: join(dir, "primitives"), source: join(dir, "design-md.source.md") };
	assert.equal(generate(opts), generate());
});

test("the shipped .label matches DESIGN.md's label role", () => {
	const label = readText(join(DS, "components", "input.css")).match(/\.label \{([^}]*)\}/)[1];
	for (const decl of ["font-size: var(--text-sm)", "font-weight: var(--weight-label)"]) assert.ok(label.includes(decl), `.label must set ${decl}`);
});

// --text-faint falls under 4.5:1 on --elevated-bg in some palettes, and base.css paints
// <small> and .text-faint faint everywhere. Raised surfaces turn them muted, which the
// contrast pairs above guard on --elevated-bg.
test("raised surfaces turn <small> and .text-faint muted", () => {
	const muted = /\{\s*color: var\(--text-muted\);\s*\}/;
	const rule = (file, selectors) => {
		const css = readText(join(DS, "components", file));
		const head = selectors.map((s) => `${s} :is(small, .text-faint)`).join(",\n");
		const at = css.indexOf(`${head} {`);
		assert.ok(at !== -1, `components/${file} needs "${head}"`);
		assert.match(css.slice(at + head.length), new RegExp(`^ ${muted.source}`), `components/${file}: that rule sets only color: var(--text-muted)`);
	};
	rule("card.css", [".card-hover:hover", ".panel-hover:hover"]);
	rule("toast.css", [".toast"]);
});
