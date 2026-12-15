#!/usr/bin/env node
// DESIGN.md generator and the design system's one cascade model.
// Usage: node tools/design-md.mjs [--check] [--entry <tokens/index.css>] [--base <base.css>]
//        [--primitives <dir>] [--source <design-md.source.md>] [--out <DESIGN.md>]
// Spec: docs/specs/2026-12-11-design-md.md.

import { readFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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
			if (name.startsWith("--") && !order.has(name)) order.set(name, { index: order.size, file: basename(rule.file) });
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
