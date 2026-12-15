#!/usr/bin/env node
// DESIGN.md generator and the design system's one cascade model.
// Usage: node tools/design-md.mjs [--check] [--entry <tokens/index.css>] [--base <base.css>]
//        [--primitives <dir>] [--source <design-md.source.md>] [--out <DESIGN.md>]
// Spec: docs/specs/2026-12-11-design-md.md.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const DS = join(ROOT, "libraries", "design-system");
export const DEFAULTS = {
	entry: join(DS, "tokens", "index.css"),
	base: join(DS, "base", "base.css"),
	primitives: join(DS, "primitives"),
	source: join(DS, "design-md.source.md"),
	out: join(DS, "DESIGN.md"),
};

export const readText = (file) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
export const rel = (file) => relative(ROOT, file).replaceAll("\\", "/");

// Selectors that target something other than the root but mirror a root context.
// The resolver skips them; aliasMismatches() checks they repeat their target.
export const ALIASES = { "body.light": ':root[data-theme="light"]' };

// Blank out comments but keep their newlines, so reported line numbers stay true.
export function stripComments(css) {
	return css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
}

// Split on commas outside (), [] and quotes.
export function splitTopLevel(text) {
	const parts = [];
	let depth = 0;
	let quote = null;
	let start = 0;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (quote) {
			if (ch === quote) quote = null;
			continue;
		}
		if (ch === '"' || ch === "'") quote = ch;
		else if (ch === "(" || ch === "[") depth++;
		else if (ch === ")" || ch === "]") depth--;
		else if (ch === "," && depth === 0) {
			parts.push(text.slice(start, i).trim());
			start = i + 1;
		}
	}
	parts.push(text.slice(start).trim());
	return parts.filter(Boolean);
}

// Split at the first comma outside parentheses: var(--x, a, b) → ["--x", "a, b"].
export function splitFirstComma(text) {
	let depth = 0;
	for (let i = 0; i < text.length; i++) {
		if (text[i] === "(") depth++;
		else if (text[i] === ")") depth--;
		else if (text[i] === "," && depth === 0) return [text.slice(0, i).trim(), text.slice(i + 1).trim()];
	}
	return [text.trim()];
}

function matchBrace(css, open) {
	let depth = 0;
	for (let i = open; i < css.length; i++) {
		if (css[i] === "{") depth++;
		else if (css[i] === "}" && --depth === 0) return i;
	}
	return -1;
}

const lineAt = (css, index) => css.slice(0, index).split("\n").length;
const CUSTOM_DECL = /--[a-z0-9-]+\s*:/i;

// One stylesheet → its @import lines and rules, in source order.
// @font-face is skipped. Any other at-rule block is skipped when it holds no custom
// property, and stops the run when it does: a token inside @media would resolve wrong.
export function parseCss(text, file) {
	const css = stripComments(text);
	const items = [];
	let i = 0;
	while (i < css.length) {
		while (i < css.length && /\s/.test(css[i])) i++;
		if (i >= css.length) break;
		const line = lineAt(css, i);
		if (css[i] === "@") {
			const name = css.slice(i + 1).match(/^[a-z-]+/i)?.[0] ?? "";
			const semi = css.indexOf(";", i);
			const brace = css.indexOf("{", i);
			if (brace === -1 || (semi !== -1 && semi < brace)) {
				if (name === "import") {
					const path = css.slice(i, semi).match(/["']([^"']+)["']/)?.[1];
					if (!path) throw new Error(`${file}:${line}: @import without a quoted path`);
					items.push({ type: "import", path, file, line });
				}
				i = semi === -1 ? css.length : semi + 1;
				continue;
			}
			const close = matchBrace(css, brace);
			if (close === -1) throw new Error(`${file}:${line}: unclosed @${name}`);
			if (name !== "font-face" && CUSTOM_DECL.test(css.slice(brace + 1, close))) {
				throw new Error(`${file}:${line}: @${name} holds a custom property, which the resolver cannot place`);
			}
			i = close + 1;
			continue;
		}
		const brace = css.indexOf("{", i);
		if (brace === -1) throw new Error(`${file}:${line}: text after the last rule`);
		const close = matchBrace(css, brace);
		if (close === -1) throw new Error(`${file}:${line}: unclosed rule`);
		const body = css.slice(brace + 1, close);
		if (body.includes("{")) throw new Error(`${file}:${line}: nested rule, which the resolver does not read`);
		const decls = [];
		for (const part of body.split(";")) {
			const colon = part.indexOf(":");
			if (colon === -1) continue;
			decls.push([part.slice(0, colon).trim(), part.slice(colon + 1).trim()]);
		}
		const selectorText = css.slice(i, brace).trim();
		items.push({ type: "rule", selectorText, selectors: splitTopLevel(selectorText), decls, file, line });
		i = close + 1;
	}
	return items;
}

// Follow @import from the entry, depth first. Import order is cascade order.
export function loadRules(entry) {
	const rules = [];
	const walk = (file) => {
		for (const item of parseCss(readText(file), rel(file))) {
			if (item.type === "import") walk(resolve(dirname(file), item.path));
			else rules.push({ ...item, order: rules.length });
		}
	};
	walk(resolve(entry));
	return rules;
}

const cmpSpec = (x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];

// CSS specificity as [ids, classes/attributes/pseudo-classes, elements].
// :not(), :is() and :has() count their most specific argument; :where() counts zero.
export function specificity(selector) {
	let a = 0;
	let b = 0;
	let c = 0;
	let s = selector.replace(/:(not|is|has|where)\(((?:[^()]|\([^()]*\))*)\)/g, (_, fn, arg) => {
		if (fn !== "where") {
			const best = splitTopLevel(arg).map(specificity).sort(cmpSpec).at(-1);
			a += best[0];
			b += best[1];
			c += best[2];
		}
		return " ";
	});
	s = s.replace(/\[[^\]]*\]/g, () => (b++, " "));
	s = s.replace(/::[a-z-]+/gi, () => (c++, " "));
	s = s.replace(/:[a-z-]+(\([^)]*\))?/gi, () => (b++, " "));
	s = s.replace(/#[\w-]+/g, () => (a++, " "));
	s = s.replace(/\.[\w-]+/g, () => (b++, " "));
	c += (s.match(/(?:^|[\s>+~])[a-z][\w-]*/gi) ?? []).length;
	return [a, b, c];
}

// Palette and type-skin names from the CSS itself, not from file names.
// "default" always leads: it is the row for an absent data-palette.
export function contextNames(rules) {
	const found = { palette: new Set(), typeskin: new Set() };
	for (const rule of rules) {
		for (const m of rule.selectorText.matchAll(/\[data-(palette|typeskin)="([a-z0-9-]+)"\]/g)) found[m[1]].add(m[2]);
	}
	found.palette.delete("default");
	return { palettes: ["default", ...found.palette], typeskins: [...found.typeskin] };
}

let doc;
// The context lives on document.documentElement: :root never matches a detached <html>.
export function contextElement({ theme = null, palette = null, typeskin = null } = {}) {
	doc ??= new JSDOM("<!doctype html><html><head></head><body></body></html>").window.document;
	const html = doc.documentElement;
	for (const [attr, value] of [["data-theme", theme], ["data-palette", palette], ["data-typeskin", typeskin]]) {
		if (value) html.setAttribute(attr, value);
		else html.removeAttribute(attr);
	}
	return html;
}

// Every state a page can be in, including data-palette="default" spelled out.
export function allContexts({ palettes, typeskins }) {
	const out = [];
	for (const theme of [null, "light"]) {
		for (const palette of [null, ...palettes]) {
			for (const typeskin of [null, ...typeskins]) out.push({ theme, palette, typeskin });
		}
	}
	return out;
}

export function loadTokens(entry = DEFAULTS.entry) {
	const rules = loadRules(entry);
	const names = contextNames(rules);
	const contexts = allContexts(names);
	const notes = [];
	for (const rule of rules) {
		const unmatched = rule.selectors.filter(
			(sel) => !(sel in ALIASES) && !contexts.some((ctx) => contextElement(ctx).matches(sel)),
		);
		if (unmatched.length === 0) continue;
		if (rule.decls.some(([name]) => name.startsWith("--"))) {
			throw new Error(`${rule.file}:${rule.line}: "${unmatched[0]}" sets custom properties but matches no theme, palette or type-skin context`);
		}
		const scope = rule.selectorText.match(/data-(?:palette|typeskin)="([a-z0-9-]+)"/)?.[1] ?? "all";
		notes.push({ scope, selectors: unmatched, decls: rule.decls, file: rule.file, line: rule.line });
	}
	const order = new Map();
	for (const rule of rules) {
		for (const [name] of rule.decls) {
			if (name.startsWith("--") && !order.has(name)) order.set(name, basename(rule.file));
		}
	}
	return { rules, names, notes, order };
}

// The winning raw value of every custom property in one context. Each rule applies
// with the specificity of its most specific matching selector, then by source order.
export function declaredTokens(tokens, ctx) {
	const el = contextElement(ctx);
	const hits = [];
	for (const rule of tokens.rules) {
		const specs = rule.selectors.filter((sel) => !(sel in ALIASES) && el.matches(sel)).map(specificity);
		if (specs.length) hits.push({ spec: specs.sort(cmpSpec).at(-1), order: rule.order, decls: rule.decls });
	}
	hits.sort((x, y) => cmpSpec(x.spec, y.spec) || x.order - y.order);
	const map = new Map();
	for (const hit of hits) for (const [name, value] of hit.decls) if (name.startsWith("--")) map.set(name, value);
	return map;
}

export function aliasMismatches(rules) {
	const problems = [];
	for (const rule of rules) {
		for (const sel of rule.selectors) {
			const target = ALIASES[sel];
			if (!target || rule.selectors.includes(target)) continue;
			const twin = rules.find((r) => r.file === rule.file && r.selectors.includes(target));
			if (!twin || JSON.stringify(twin.decls) !== JSON.stringify(rule.decls)) {
				problems.push(`${rule.file}:${rule.line}: ${sel} does not repeat the declarations of ${target}`);
			}
		}
	}
	return problems;
}

// Declarations of the first rule in `file` (a basename) that lists `selector`.
export function declaredIn(tokens, selector, file) {
	const rule = tokens.rules.find((r) => basename(r.file) === file && r.selectors.includes(selector));
	return rule ? Object.fromEntries(rule.decls) : {};
}

// Replace every var(--x[, fallback]) with the token's value, recursively.
export function substitute(value, map, seen = new Set()) {
	let out = "";
	let i = 0;
	for (;;) {
		const at = value.indexOf("var(", i);
		if (at === -1) return out + value.slice(i);
		out += value.slice(i, at);
		let depth = 0;
		let end = at + 3;
		for (; end < value.length; end++) {
			if (value[end] === "(") depth++;
			else if (value[end] === ")" && --depth === 0) break;
		}
		const [name, fallback] = splitFirstComma(value.slice(at + 4, end));
		if (seen.has(name)) throw new Error(`var() cycle through ${name}`);
		if (map.has(name)) out += substitute(map.get(name), map, new Set([...seen, name]));
		else if (fallback !== undefined) out += substitute(fallback, map, seen);
		else throw new Error(`${name} is not defined in this context`);
		i = end + 1;
	}
}

const NAMED = { black: [0, 0, 0, 1], white: [255, 255, 255, 1], transparent: [0, 0, 0, 0] };

// A computed CSS color → [r, g, b, a] with channels 0–255 and alpha 0–1, or null.
export function parseColor(text) {
	const v = text.trim().toLowerCase();
	if (Object.hasOwn(NAMED, v)) return [...NAMED[v]];
	const hex = v.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/);
	if (hex) {
		let h = hex[1];
		if (h.length <= 4) h = [...h].map((ch) => ch + ch).join("");
		const [r, g, b, a] = [0, 2, 4, 6].map((k) => Number.parseInt(h.slice(k, k + 2) || "ff", 16));
		return [r, g, b, a / 255];
	}
	const fn = v.match(/^rgba?\((.*)\)$/);
	if (fn) {
		const [channels, slashAlpha] = fn[1].split("/").map((s) => s.trim());
		const parts = channels.split(/[\s,]+/).filter(Boolean);
		if (parts.length < 3) return null;
		const alphaText = slashAlpha ?? parts[3];
		const alpha = alphaText === undefined ? 1 : alphaText.endsWith("%") ? Number.parseFloat(alphaText) / 100 : Number.parseFloat(alphaText);
		const rgba = [...parts.slice(0, 3).map(Number), alpha];
		return rgba.every(Number.isFinite) ? rgba : null;
	}
	const mix = v.match(/^color-mix\(in srgb,\s*(.*)\)$/);
	if (mix) {
		const side = (s) => {
			const m = s.match(/^(.*?)\s+(\d+(?:\.\d+)?)%$/);
			return m ? [parseColor(m[1]), Number(m[2]) / 100] : [parseColor(s), null];
		};
		const [first, second] = splitFirstComma(mix[1]);
		const [ca, pa] = side(first);
		const [cb, pb] = side(second ?? "");
		if (!ca || !cb || pa > 1 || pb > 1) return null;
		// CSS Color 5: a missing percentage is the rest of 100%. Two given percentages
		// are normalized to their sum, and a sum under 100% scales the result's alpha.
		let p1 = pa ?? (pb === null ? 0.5 : 1 - pb);
		let p2 = pb ?? 1 - p1;
		// Snap float drift only: 7.7% + 92.3% must sum to 1, or contrast() refuses the mix.
		const raw = p1 + p2;
		const sum = Math.abs(raw - 1) < 1e-9 ? 1 : raw;
		if (!(sum > 0)) return null;
		p1 /= sum;
		p2 = sum === 1 ? 1 - p1 : p2 / sum;
		// Interpolate premultiplied channels, so a mix toward transparent keeps its color.
		const alpha = ca[3] * p1 + cb[3] * p2;
		const channel = (k) => (alpha === 0 ? 0 : Math.round((ca[k] * ca[3] * p1 + cb[k] * cb[3] * p2) / alpha));
		return [channel(0), channel(1), channel(2), alpha * Math.min(sum, 1)];
	}
	return null;
}

export const colorOf = (value, map = new Map()) => parseColor(substitute(value, map));

export function tokenColor(map, name) {
	if (!map.has(name)) throw new Error(`${name} is not defined in this context`);
	const rgba = colorOf(map.get(name), map);
	if (!rgba) throw new Error(`${name} is not a color: ${map.get(name)}`);
	return rgba;
}

export function toHex([r, g, b, a = 1]) {
	const hh = (n) => Math.round(n).toString(16).padStart(2, "0");
	return `#${hh(r)}${hh(g)}${hh(b)}${a < 1 ? hh(a * 255) : ""}`;
}

export function luminance([r, g, b]) {
	const lin = (ch) => {
		const c = ch / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a, b) {
	if ((a[3] ?? 1) < 1 || (b[3] ?? 1) < 1) throw new Error("contrast needs opaque colors");
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

// The 2 × palettes contexts the tables and contrast tests use, palette-major, default first.
export function paletteContexts(tokens) {
	const out = [];
	for (const palette of tokens.names.palettes) {
		for (const theme of [null, "light"]) {
			const ctx = { theme, palette: palette === "default" ? null : palette, typeskin: null };
			out.push({ label: `${palette} ${theme ?? "dark"}`, palette, theme: theme ?? "dark", ctx, map: declaredTokens(tokens, ctx) });
		}
	}
	return out;
}

// ── Generator ──────────────────────────────────────────────────────────────

export const SECTIONS = ["Overview", "Colors", "Typography", "Layout", "Elevation & Depth", "Shapes", "Motion", "Components", "Do's and Don'ts"];
const SURFACE_ROLES = ["--page-bg", "--panel-bg", "--card-bg", "--elevated-bg", "--interactive-bg"];
const PALETTE_COLUMNS = ["--page-bg", "--card-bg", "--text", "--text-muted", "--accent", "--accent-strong", "--accent-solid", "--on-accent", "--control-border", "--font-display"];
const TYPESKIN_COLUMNS = ["--font-display", "--weight-display", "--tracking-display", "--tracking-heading"];
const ROLE_ELEMENTS = [["display", "h1"], ["heading", "h2"], ["title", "h3"], ["body", "body"]];
const ROLE_PROPS = { "font-family": "fontFamily", "font-weight": "fontWeight", "font-size": "fontSize", "line-height": "lineHeight", "letter-spacing": "letterSpacing" };
const CLI_FLAGS = new Set(["--check", "--entry", "--base", "--primitives", "--source", "--out"]);
// Names the prose uses as placeholders, never as tokens ("Write `var(--name)` in code").
const PLACEHOLDERS = new Set(["--name"]);
const MARKER = /^<!-- (tokens|include):([a-z0-9./-]+) -->$/;

export function buildModel(opts = {}) {
	const o = { ...DEFAULTS, ...opts };
	const tokens = loadTokens(o.entry);
	const contexts = paletteContexts(tokens);
	return { o, tokens, contexts, dark: contexts[0].map, light: contexts[1].map, base: loadRules(o.base) };
}

// Custom properties first declared in one token file, in source order.
const tokensFrom = (model, file) => [...model.tokens.order].filter(([, f]) => f === file).map(([name]) => name);

// A token's computed value for display: hex when it is a color, else the substituted string.
function display(map, name) {
	const value = substitute(map.get(name), map);
	const rgba = parseColor(value);
	return rgba ? toHex(rgba) : value;
}

function elementDecls(rules, element) {
	const out = {};
	for (const rule of rules) if (rule.selectors.includes(element)) for (const [p, v] of rule.decls) out[p] = v;
	return out;
}

// Type roles read from base.css. An unset property inherits from body, and body from html.
export function typographyRoles(model) {
	const body = { ...elementDecls(model.base, "html"), ...elementDecls(model.base, "body") };
	const roles = {};
	for (const [role, element] of ROLE_ELEMENTS) {
		const decls = element === "body" ? body : { ...body, ...elementDecls(model.base, element) };
		const props = element === "body" ? ["font-family", "font-size", "line-height"] : Object.keys(ROLE_PROPS);
		roles[role] = {};
		for (const p of props) {
			if (decls[p] === undefined) throw new Error(`${rel(model.o.base)}: ${element} has no ${p}, not even inherited`);
			roles[role][p] = decls[p];
		}
	}
	roles.label = { "font-family": "var(--font-sans)", "font-weight": "var(--weight-label)", "font-size": "var(--text-sm)" };
	return roles;
}

const yamlString = (s) => (s.includes('"') ? `'${s.replaceAll("'", "''")}'` : `"${s}"`);
const yamlScalar = (s) => (/^-?\d+(\.\d+)?$/.test(s) ? s : yamlString(s));
const yamlKey = (name) => name.replace(/^--/, "");

function frontMatter(model, meta) {
	const { dark } = model;
	const lines = [
		"---",
		"# Generated in workbench from libraries/design-system/design-md.source.md. Edit it there and run npm run design-md.",
		"version: alpha",
		`name: ${yamlString(meta.name)}`,
		`description: ${yamlString(meta.description)}`,
		"colors:",
	];
	for (const name of tokensFrom(model, "colors.css")) {
		if (name.endsWith("-rgb") || !dark.has(name)) continue;
		const rgba = colorOf(dark.get(name), dark);
		if (rgba) lines.push(`  ${yamlKey(name)}: "${toHex(rgba)}"`);
	}
	lines.push("typography:");
	for (const [role, props] of Object.entries(typographyRoles(model))) {
		lines.push(`  ${role}:`);
		for (const [p, raw] of Object.entries(props)) lines.push(`    ${ROLE_PROPS[p]}: ${yamlScalar(substitute(raw, dark))}`);
	}
	for (const [section, file] of [["rounded", "radius.css"], ["spacing", "spacing.css"], ["motion", "motion.css"]]) {
		lines.push(`${section}:`);
		for (const name of tokensFrom(model, file)) lines.push(`  ${yamlKey(name)}: ${yamlScalar(substitute(dark.get(name), dark))}`);
	}
	lines.push("---");
	return lines.join("\n");
}

const code = (s) => `\`${s}\``;
const table = (head, rows) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
const tokenTable = (m, file) => table(["Token", "Value"], tokensFrom(m, file).map((n) => [code(n), code(display(m.dark, n))]));
const VAR_ALIAS = /^var\((--[a-z0-9-]+)\)$/;
const aliasOf = (map, role) => map.get(role).match(VAR_ALIAS)?.[1] ?? map.get(role);

function roleTable(m) {
	const cell = (raw) => (raw === undefined ? "not set" : `${code(substitute(raw, m.dark))} (${code(raw.replace(VAR_ALIAS, "$1"))})`);
	return table(["Role", ...Object.values(ROLE_PROPS)], Object.entries(typographyRoles(m)).map(([role, props]) => [role, ...Object.keys(ROLE_PROPS).map((p) => cell(props[p]))]));
}

const RENDERERS = {
	"surface-roles": (m) =>
		table(["Role", "Dark", "Light"], SURFACE_ROLES.map((role) => [code(role), ...[m.dark, m.light].map((map) => `${code(aliasOf(map, role))} ${code(display(map, role))}`)])),
	palettes: (m) =>
		table(["data-palette", "Theme", ...PALETTE_COLUMNS.map(code)], m.contexts.map((c) => [code(c.palette), c.theme, ...PALETTE_COLUMNS.map((n) => code(display(c.map, n)))])),
	"element-notes": (m) =>
		m.tokens.notes.length === 0
			? "No palette styles elements directly."
			: m.tokens.notes.map((n) => `- **${n.scope}:** ${n.selectors.map(code).join(", ")} sets ${n.decls.map(([p, v]) => code(`${p}: ${v}`)).join(", ")}.`).join("\n"),
	typography: (m) => [tokenTable(m, "typography.css"), "", roleTable(m)].join("\n"),
	typeskins: (m) => {
		const skins = m.tokens.names.typeskins;
		if (skins.length === 0) return "This project has no type skins.";
		const rows = skins.map((skin) => {
			const map = declaredTokens(m.tokens, { theme: null, palette: null, typeskin: skin });
			return [code(skin), ...TYPESKIN_COLUMNS.map((n) => code(display(map, n)))];
		});
		return [table(["data-typeskin", ...TYPESKIN_COLUMNS.map(code)], rows), "", "Skins combine with any palette."].join("\n");
	},
	spacing: (m) => tokenTable(m, "spacing.css"),
	shadows: (m) =>
		[
			table(["Token", "Dark", "Light"], tokensFrom(m, "shadows.css").map((n) => [code(n), code(display(m.dark, n)), code(display(m.light, n))])),
			"",
			"`--shadow-focus` is a halo beside the outline ring, never the only focus indicator. See Do's and Don'ts.",
			"",
			tokenTable(m, "layers.css"),
		].join("\n"),
	radius: (m) => tokenTable(m, "radius.css"),
	motion: (m) => tokenTable(m, "motion.css"),
};

export function parseSource(text, file) {
	const header = text.match(/^<!-- design-md\n([\s\S]*?)\n-->\n/);
	if (!header) throw new Error(`${file}:1: the source must open with a <!-- design-md --> header`);
	const meta = {};
	for (const l of header[1].split("\n")) {
		const i = l.indexOf(":");
		if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim();
	}
	for (const k of ["name", "description"]) if (!meta[k]) throw new Error(`${file}:1: the header needs a ${k} line`);
	const offset = header[0].split("\n").length - 1;
	const lines = text.slice(header[0].length).split("\n").map((t, i) => ({ text: t, line: i + 1 + offset }));
	return { meta, lines, file };
}

// Token names in backticks: a span that is exactly --name, or var(--name) inside a span.
export function proseTokens(lines) {
	const found = [];
	for (const { text, line } of lines) {
		for (const span of text.matchAll(/`([^`]+)`/g)) {
			const names = /^--[a-z0-9-]+$/.test(span[1]) ? [span[1]] : [...span[1].matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]);
			for (const name of names) if (!CLI_FLAGS.has(name) && !PLACEHOLDERS.has(name)) found.push({ name, line });
		}
	}
	return found;
}

function knownTokens(model) {
	const names = new Set(model.tokens.order.keys());
	for (const f of readdirSync(model.o.primitives).filter((n) => n.endsWith(".css"))) {
		for (const m of stripComments(readText(join(model.o.primitives, f))).matchAll(/(--[a-z0-9-]+)\s*:/g)) names.add(m[1]);
	}
	return names;
}

// An included doc loses its H1, and its headings step down one level.
export function includeDoc(file) {
	return readText(file).replace(/^# .*\n+/, "").replace(/^(#{2,5}) /gm, "#$1 ").trimEnd();
}

function renderBody(model, source) {
	const known = knownTokens(model);
	const problems = proseTokens(source.lines).filter((t) => !known.has(t.name)).map((t) => `${source.file}:${t.line}: ${t.name} is not a token in the token files or primitives`);
	const seen = new Set();
	const out = [];
	for (const { text, line } of source.lines) {
		if (!text.trimStart().startsWith("<!--")) {
			out.push(text);
			continue;
		}
		const m = text.trim().match(MARKER);
		if (!m) throw new Error(`${source.file}:${line}: unknown marker ${text.trim()}`);
		const id = `${m[1]}:${m[2]}`;
		if (seen.has(id)) throw new Error(`${source.file}:${line}: marker ${id} is used twice`);
		seen.add(id);
		if (m[1] === "include") {
			const file = join(dirname(model.o.source), m[2]);
			const lines = readText(file).split("\n").map((t, i) => ({ text: t, line: i + 1 }));
			for (const t of proseTokens(lines)) if (!known.has(t.name)) problems.push(`${rel(file)}:${t.line}: ${t.name} is not a token in the token files or primitives`);
			out.push(includeDoc(file));
		} else if (Object.hasOwn(RENDERERS, m[2])) out.push(RENDERERS[m[2]](model));
		else throw new Error(`${source.file}:${line}: unknown marker ${id}`);
	}
	if (problems.length) throw new Error(problems.join("\n"));
	const missing = Object.keys(RENDERERS).filter((k) => !seen.has(`tokens:${k}`));
	if (missing.length) throw new Error(`${source.file}: markers never used: ${missing.join(", ")}`);
	return out.join("\n");
}

export function generate(opts = {}) {
	const model = buildModel(opts);
	const source = parseSource(readText(model.o.source), rel(model.o.source));
	const body = renderBody(model, source).replace(/^\n*/, "\n");
	return `${frontMatter(model, source.meta)}\n${body}`.replace(/\n*$/, "\n");
}

// ── CLI ────────────────────────────────────────────────────────────────────

function main(argv) {
	const opts = {};
	let check = false;
	let text;
	try {
		for (let i = 0; i < argv.length; i++) {
			const a = argv[i];
			if (a === "--check") check = true;
			else if (CLI_FLAGS.has(a) && argv[i + 1]) opts[a.slice(2)] = resolve(argv[++i]);
			else throw new Error(`unknown argument ${a}`);
		}
		text = generate(opts);
	} catch (e) {
		console.error(`design-md: ${e.message}`);
		process.exit(2);
	}
	const out = opts.out ?? DEFAULTS.out;
	if (check) {
		let current = "";
		try {
			current = readText(out);
		} catch {}
		if (current !== text) {
			console.error(`design-md: ${rel(out)} is stale. Run npm run design-md.`);
			process.exit(1);
		}
		console.log(`design-md: ${rel(out)} is current`);
		return;
	}
	writeFileSync(out, text);
	console.log(`design-md: wrote ${rel(out)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
