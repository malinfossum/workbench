import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { colorOf, contrast, declaredIn, loadTokens, paletteContexts, tokenColor } from "./design-md.mjs";

const TOKENS = loadTokens();

const DS = join(dirname(fileURLToPath(import.meta.url)), "..", "libraries", "design-system");
// Normalize CRLF so content assertions hold on Windows checkouts (core.autocrlf).
export const read = (p) => readFileSync(join(DS, p), "utf8").replaceAll("\r\n", "\n");

test("every @font-face src resolves to a bundled real woff2", () => {
	const css = read("tokens/typography.css");
	const srcs = [...css.matchAll(/url\("\.\.\/(assets\/fonts\/[^"]+\.woff2)"\)/g)].map((m) => m[1]);
	assert.ok(srcs.length >= 15, `expected >=15 font srcs (7 existing + 8 new), got ${srcs.length}`);
	for (const rel of srcs) {
		const abs = join(DS, rel);
		assert.ok(existsSync(abs), `missing font file ${rel}`);
		const magic = readFileSync(abs).subarray(0, 4).toString("ascii");
		assert.equal(magic, "wOF2", `${rel} is not a woff2 file`);
	}
});

test("base identity (:root) is Sora display + Figtree body, Inter is gone", () => {
	// This is the FALLBACK identity, not what unpinned consumers render (see the next
	// test) — gold/wend/tidsro/kenaz never set their own --font-display, so they still
	// derive Sora from here. Changing these values would silently reskin all four.
	const css = read("tokens/typography.css");
	assert.match(css, /--font-sans:\s*"Figtree"/, "--font-sans must lead with Figtree");
	assert.match(css, /--font-display: "Sora", "Figtree", sans-serif;/);
	assert.ok(!css.includes("Inter"), "Inter must not appear in typography.css");
	for (const fam of ["Sora", "Figtree", "Instrument Serif", "Schibsted Grotesk", "Atkinson Hyperlegible Next", "Fraunces", "Space Grotesk"]) {
		assert.ok(css.includes(`font-family: "${fam}"`), `missing @font-face for ${fam}`);
	}
	assert.match(css, /--weight-display: 600;/);
	assert.match(css, /--tracking-display: -0\.03em;/);
	assert.match(css, /--tracking-heading: -0\.02em;/);
});

test("default identity is the house amber-gold: no-palette state renders the warm-black ground with the midpoint amber accent", () => {
	const colors = read("tokens/colors.css");
	assert.match(colors, /\[data-palette="default"\],\nhtml:not\(\[data-palette\]\) \{/, "the default block must exist in colors.css");
	const block = declaredIn(TOKENS, "html:not([data-palette])", "colors.css");
	assert.equal(block["--accent-rgb"], "222 166 72", "default accent must be the Kenaz/Gold midpoint");
	assert.equal(block["--surface-2"], "#0b0a09", "default surfaces must be Kenaz's");
	assert.equal(block["--on-accent"], "#241704", "default on-accent must be Kenaz's dark ink");

	const oled = read("tokens/palettes/_oled.css");
	assert.ok(!oled.includes('[data-palette="default"]'), "_oled.css selector list must no longer carry the default identity");
	assert.ok(!oled.includes("html:not([data-palette])"), "_oled.css selector list must no longer carry the no-palette-attribute state");

	const typo = read("tokens/typography.css");
	assert.ok(!typo.includes('[data-palette="default"]'), "typography.css must carry no default block — Sora inherits from :root");
});

test("base headings and stat numbers carry the display face", () => {
	const base = read("base/base.css");
	assert.match(base, /h1,\nh2,\nh3,\nh4 \{[^}]*font-family: var\(--font-display\);/s);
	assert.match(base, /h1,\nh2,\nh3,\nh4 \{[^}]*font-weight: var\(--weight-display\);/s);
	assert.match(base, /h1,\nh2,\nh3,\nh4 \{[^}]*letter-spacing: var\(--tracking-heading\);/s);
	assert.match(base, /h1,\nh2 \{\n\tletter-spacing: var\(--tracking-display\);\n\}/);
	assert.match(read("components/stat.css"), /\.stat-value \{[^}]*font-family: var\(--font-display\);/s);
});

test("[hidden] wins against component display rules, once, at the root", () => {
	// An author `display` beats the UA [hidden] rule regardless of specificity,
	// so the reset must carry an !important guard (#6).
	assert.match(read("base/reset.css"), /\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/);
	// With the root guard in place, no component needs a local [hidden] patch.
	for (const file of ["tabs", "button", "badge", "input", "nav", "toast"]) {
		assert.ok(!read(`components/${file}.css`).includes("[hidden]"), `components/${file}.css should not carry a local [hidden] patch`);
	}
});

test("radius scale is the crisp remap", () => {
	const css = read("tokens/radius.css");
	for (const [token, value] of Object.entries({
		"--radius-xs": "0.25rem",
		"--radius-sm": "0.375rem",
		"--radius-md": "0.5rem",
		"--radius-lg": "0.75rem",
		"--radius-xl": "1rem",
		"--radius-pill": "999px",
	})) {
		assert.ok(css.includes(`${token}: ${value};`), `${token} should be ${value}`);
	}
});

test("components sit on the right radius size class", () => {
	for (const [file, token] of [
		["components/badge.css", "--radius-xs"],
		["components/button.css", "--radius-sm"],
		["components/input.css", "--radius-sm"],
		["components/card.css", "--radius-md"],
		["components/table.css", "--radius-md"],
		["components/alert.css", "--radius-md"],
		["components/modal.css", "--radius-lg"],
	]) {
		assert.ok(read(file).includes(`border-radius: var(${token})`), `${file} should use ${token}`);
	}
});

test("interactive controls are 44px, the touch-target floor", () => {
	// Was pinned to 2.625rem (42px) from 2.0.0's shape pass until 2.0.2. WCAG 2.5.8 (AA) only
	// asks for 24x24, so 42px was never a conformance failure — but 44x44 is the house standard
	// from 2.5.5 Enhanced, and it is the number consumers write their own a11y checks against.
	// Wend synced 1.2.0 -> 2.0.1, its 44px rule met a 42px bundle, and this assertion was
	// happily green the whole time. Since 3.10.0 every control reads its floor from the
	// --control-height token as min-block-size: this test checks each control file uses the
	// token, the token is at least 2.75rem (raising it passes, dropping it fails) and
	// .icon-btn takes the token as its inline size.
	const FLOOR_REM = 2.75;
	for (const file of ["components/input.css", "components/tabs.css"]) {
		assert.match(read(file), /min-block-size: var\(--control-height\);/, `${file}: the control lost its floor`);
	}
	const token = Number(read("tokens/spacing.css").match(/--control-height:\s*([\d.]+)rem;/)?.[1]);
	assert.ok(token >= FLOOR_REM, `--control-height is ${token}rem, under the ${FLOOR_REM}rem floor`);
	assert.match(read("components/button.css"), /\.icon-btn \{\s*inline-size: var\(--control-height\);/, ".icon-btn lost its floor");
});

test("the skip link takes the 44px floor, with its text centered in it", () => {
	// Padding plus the line box gave 41.6px, and base.css is outside the control files above.
	const rule = read("base/base.css").match(/^\.skip-link \{[^}]*\}/m)?.[0] ?? "";
	for (const decl of ["min-block-size: var(--control-height);", "align-content: center;"]) {
		assert.ok(rule.includes(decl), `.skip-link needs ${decl}`);
	}
	assert.doesNotMatch(rule, /display:\s*(inline-)?(flex|grid)/, "flex and grid drop the spaces around inline markup in the label");
});

test("the skip link draws its whole focus ring inside its box", () => {
	// It sits at 0,0, so the base ring (2px outside the box) lost its top and left sides.
	const base = read("base/base.css");
	const rule = base.match(/^\.skip-link:focus-visible \{[^}]*\}/m)?.[0] ?? "";
	const px = (re, css) => Number(css.match(re)?.[1] ?? Number.NaN);
	const width = px(/^:focus-visible \{[^}]*outline: (\d+)px/m, base);
	const offset = px(/outline-offset: (-?\d+)px;/, rule);
	assert.ok(offset <= -width, `offset ${offset}px must pull the ${width}px outline inside the box`);
	assert.ok(rule.includes("box-shadow: inset var(--shadow-focus);"), "the halo must move inside with the outline");
	assert.doesNotMatch(rule, /outline: *none/);
	// The inner edge of the ring meets the link's own fill, not the page (SC 1.4.11). Its outer
	// edge meets the halo, as the base ring's inner edge does on every other control.
	for (const { label, map } of paletteContexts(TOKENS)) {
		const c = contrast(tokenColor(map, "--accent-strong"), tokenColor(map, "--surface-3"));
		assert.ok(c >= 3, `${label}: focus ring on --surface-3 is ${c.toFixed(2)}:1 (needs >=3)`);
	}
});

test("a text button is drawn at --button-height but is still --control-height to hit", () => {
	// 3.16.0: a mouse user sees a 36 px button and can hit 44 px of it. Everywhere the drawn
	// height matters more (touch, icon-only, beside a field) --button-height is the full
	// --control-height, and the hit area collapses to the button's own edge.
	const css = read("components/button.css").replace(/\/\*[\s\S]*?\*\//g, "");
	const height = Number(read("tokens/spacing.css").match(/--button-height:\s*([\d.]+)rem;/)?.[1]);
	assert.ok(height >= 2.25, `--button-height is ${height}rem, under 2.25rem (36 px)`);
	assert.match(css, /\.btn \{[^}]*position: relative;[^}]*min-block-size: var\(--button-height\);/s);
	const hit = css.match(/\.btn::after \{([^}]*)\}/s)?.[1];
	assert.ok(hit, "button.css must draw the hit area with .btn::after");
	assert.match(hit, /position: absolute;/);
	assert.match(hit, /inset: calc\(\(var\(--button-height\) - var\(--control-height\)\) \/ 2 - 1px\) -1px;/);
	assert.match(css, /@media \(pointer: coarse\) \{\s*:root \{\s*--button-height: var\(--control-height\);/);
	assert.match(css, /\.icon-btn,\s*:is\(\.control-row, \.switcher, \.row-list, \.card-grid, \[data-align\]\) \{\s*--button-height: var\(--control-height\);/);
	// The hit area must not steal the focus ring: .btn sets a box-shadow of its own.
	assert.match(css, /\.btn:focus-visible \{[^}]*box-shadow: var\(--shadow-focus\);/s);
});

test("every button label clears 4.5:1 on its own fill, at rest and on hover", () => {
	const css = `\n${read("components/button.css")}`;
	const rule = (selector, property) => css.match(new RegExp(`\\n${selector.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")} \\{[^}]*?[\\t;]${property}: ([^;]+);`, "s"))?.[1];
	for (const { label, map } of paletteContexts(TOKENS)) {
		for (const [name, fill, ink] of [
			[".btn", rule(".btn", "background"), rule(".btn", "color")],
			[".btn:hover", rule(".btn:hover", "background"), rule(".btn", "color")],
			[".btn-secondary", rule(".btn-secondary", "background"), rule(".btn", "color")],
			[".btn-secondary:hover", rule(".btn-secondary:hover", "background"), rule(".btn", "color")],
			[".btn-danger", rule(".btn-danger", "background"), rule(".btn-danger", "color")],
			[".btn-danger:hover", rule(".btn-danger:hover", "background"), rule(".btn-danger", "color")],
		]) {
			assert.ok(fill && ink, `${name} must set its fill and ink`);
			const c = contrast(colorOf(fill, map), colorOf(ink, map));
			assert.ok(c >= 4.5, `${label}: ${name} label is ${c.toFixed(2)}:1 (needs >=4.5)`);
		}
	}
});

test("a pressed button has a readable label and the whole focus ring, and a ghost button shows its hover", () => {
	const css = `\n${read("components/button.css")}`;
	assert.match(css, /\n\.btn-primary\[aria-pressed="true"\] \{\s*color: var\(--text\);/, "a pressed primary must drop --on-accent");
	const focused = css.match(/\n\.btn\[aria-pressed="true"\]:focus-visible \{([^}]*)\}/)?.[1] ?? "";
	assert.match(focused, /inset 0 0 0 1px var\(--accent\),\s*var\(--shadow-focus\);/);
	assert.match(css, /\n\.btn-ghost:hover \{[^}]*background: var\(--surface-5\);/);
	for (const { label, map } of paletteContexts(TOKENS)) {
		// The dark wash is translucent, so lay it over the raised surface it can sit on.
		const alpha = map.get("--accent-soft").match(/\/ (\d+)%\)$/)?.[1];
		const fill = alpha ? `color-mix(in srgb, var(--accent) ${alpha}%, var(--elevated-bg))` : "var(--accent-soft)";
		const c = contrast(colorOf(fill, map), colorOf("var(--text)", map));
		assert.ok(c >= 4.5, `${label}: a pressed label is ${c.toFixed(2)}:1 (needs >=4.5)`);
	}
});

test("--danger-text clears 4.5:1 on every surface, also under the 10% danger wash of a focused menu item", () => {
	for (const { label, map } of paletteContexts(TOKENS)) {
		const ink = colorOf("var(--danger-text)", map);
		for (const surface of ["--page-bg", "--surface-2", "--card-bg", "--elevated-bg"]) {
			for (const fill of [`var(${surface})`, `color-mix(in srgb, var(--danger) 10%, var(${surface}))`]) {
				const c = contrast(colorOf(fill, map), ink);
				assert.ok(c >= 4.5, `${label}: --danger-text on ${fill} is ${c.toFixed(2)}:1 (needs >=4.5)`);
			}
		}
	}
});

test("a button built as a link keeps its own label color on hover and focus", () => {
	// a:hover outranks .btn-primary, so without the exclusion the label turned --text on the accent fill.
	const base = read("base/base.css");
	assert.match(base, /a:where\(:not\(\.btn\)\):hover,\s*a:where\(:not\(\.btn\)\):focus-visible \{/);
	assert.doesNotMatch(base, /\na:(hover|focus-visible)/);
});

test("single-line fields carry no block padding, so they share the 44px of .btn", () => {
	// The floor test above stayed green while .input rendered 51.6px and .select 47px beside
	// a 44px .btn: 0.75rem block padding on top of the 25.6px line box overshot min-height.
	// Measured live in the sandbox after the fix: input, date input, select, .btn and
	// .icon-btn all 44.00px on one bottom edge, and all 88px at 200% root font size.
	const css = read("components/input.css");
	const shared = css.match(/\.input,\s*\.textarea,\s*\.select \{([^}]*)\}/)?.[1];
	assert.ok(shared, "input.css must keep the shared .input/.textarea/.select rule");
	assert.match(shared, /padding: 0 [\d.]+rem;/, "shared field rule must zero block padding");
	assert.doesNotMatch(shared, /padding-block|padding-top|padding-bottom/);
	assert.match(read("components/button.css"), /\.btn \{[^}]*padding-inline:/s, ".btn must stay inline-padding only");
	// The textarea is multi-line and still wants breathing room above the first line.
	assert.match(css, /\.textarea \{[^}]*padding-block: [\d.]+rem;/s);
});

test("solid primary button meets 4.5:1 in every theme and palette", () => {
	for (const { label, map } of paletteContexts(TOKENS)) {
		const ink = tokenColor(map, "--on-accent");
		for (const fill of ["--accent-solid", "--accent-solid-strong"]) {
			const c = contrast(tokenColor(map, fill), ink);
			assert.ok(c >= 4.5, `${label}: ${fill} vs --on-accent is ${c.toFixed(2)}:1 (needs >=4.5)`);
		}
	}
});

test("default-theme solid button keeps real AA headroom, not a 0.09 margin", () => {
	// The 4.5 floor above catches outright failure; the default identity additionally
	// holds >=5.0 so a small accent nudge can't land it on the AA line unnoticed (#10).
	// classic carries the plain :root values this test guarded before 3.0.0.
	for (const { label, map } of paletteContexts(TOKENS).filter((c) => c.palette === "default" || c.palette === "classic")) {
		const ink = tokenColor(map, "--on-accent");
		for (const fill of ["--accent-solid", "--accent-solid-strong"]) {
			const c = contrast(tokenColor(map, fill), ink);
			assert.ok(c >= 5.0, `${label}: ${fill} vs --on-accent is ${c.toFixed(2)}:1 (needs >=5.0 headroom)`);
		}
	}
});

test("control boundaries carry --control-border and clear SC 1.4.11's 3:1 in every theme and palette", () => {
	// Issue #16: .input/.textarea/.select drew their edge with --border (1.22–1.50:1
	// against the page in every theme), and WCAG 2.2 SC 1.4.11 asks 3:1 for the visual
	// information that identifies a control. No decorative border token clears that, so
	// controls point at a dedicated --control-border instead — same route as the 42px
	// floor. Floors, not equalities: a palette may tune its value, only a drop fails.
	const input = read("components/input.css");
	const button = read("components/button.css");

	// Wiring: the interactive boundary is the token, never the decorative --border.
	assert.match(input, /\.input,\n\.textarea,\n\.select \{[^}]*border: 1px solid var\(--control-border\);/s);
	// A text button is identified by its label, which 1.4.11 accepts, so its edge is soft
	// (3.16.0). Without a fill or without a visible label the edge does the work again.
	assert.match(button, /\.btn \{[^}]*border: 1px solid var\(--button-edge\);/s);
	assert.match(button, /\.btn-ghost,\s*\.icon-btn:where\(:not\(\.btn-primary\)\) \{[^}]*border-color: var\(--control-border\);/s);
	// The tinted variants set their own edge, so the token alone doesn't reach them.
	assert.match(button, /prefers-contrast: more\) \{[^}]*--button-edge: var\(--control-border\);\s*\}\s*\.btn-secondary,\s*\.btn-danger \{\s*border-color: var\(--control-border\);/s);
	for (const file of ["components/input.css", "components/button.css"]) {
		for (const legacy of ["var(--border)", "var(--border-strong)"]) {
			assert.ok(!read(file).includes(legacy), `${file} still points a control boundary at ${legacy}`);
		}
	}

	// The floor itself: 3:1 against the page ground, the field fill (--surface-2), cards
	// and raised surfaces, per scope. The issue's measured table, turned into an assertion.
	for (const { label, map } of paletteContexts(TOKENS)) {
		const grounds = [
			["page", tokenColor(map, "--page-bg")],
			["field", tokenColor(map, "--surface-2")],
			["card", tokenColor(map, "--card-bg")],
			["elevated", tokenColor(map, "--elevated-bg")],
		];
		for (const [what, value] of [
			["--control-border", map.get("--control-border")],
		]) {
			const rgb = colorOf(value, map);
			assert.ok(rgb, `${label}: ${what} (${value}) is not a color`);
			for (const [ground, groundRgb] of grounds) {
				const c = contrast(rgb, groundRgb);
				assert.ok(c >= 3, `${label}: ${what} vs ${ground} is ${c.toFixed(2)}:1 (needs >=3, SC 1.4.11)`);
			}
		}
	}

	// Decorative edges are outside SC 1.4.11 and must NOT move (issue #16 scope).
	for (const file of ["card", "alert", "table", "toast", "modal"]) {
		assert.ok(
			!read(`components/${file}.css`).includes("--control-border"),
			`components/${file}.css draws decorative edges — it keeps --border, not --control-border`,
		);
	}
});

test("classic.css preserves the pre-3.0.0 default byte-for-byte (values, not whole-file bytes)", () => {
	const typo = read("tokens/typography.css");

	const rootDark = declaredIn(TOKENS, ":root", "colors.css");
	const rootLight = declaredIn(TOKENS, ':root[data-theme="light"]', "colors.css");
	const classicDark = declaredIn(TOKENS, '[data-palette="classic"]', "classic.css");
	const classicLight = declaredIn(TOKENS, '[data-theme="light"][data-palette="classic"]', "classic.css");

	for (const token of [
		"--surface-1", "--surface-2", "--surface-3", "--surface-4", "--surface-5",
		"--text", "--text-muted", "--text-faint",
		"--border", "--border-strong", "--border-soft",
		"--accent-rgb", "--accent-strong-rgb",
		"--accent-solid", "--accent-solid-strong", "--on-accent",
	]) {
		assert.equal(classicDark[token], rootDark[token], `classic.css ${token} must match the plain :root value`);
	}
	assert.equal(classicDark["--control-border"], undefined, "classic.css inherits --control-border from :root");
	for (const token of ["--accent-rgb", "--accent-strong-rgb"]) {
		assert.equal(classicLight[token], rootLight[token], `classic.css light ${token} must match :root[data-theme="light"]`);
	}

	assert.match(typo, /--font-display: "Sora", "Figtree", sans-serif;/, "typography.css :root must still declare the Sora/Figtree display stack");
	assert.equal(classicDark["--font-display"], '"Sora", "Figtree", sans-serif', "classic.css --font-display must match :root's");
});

test("kenaz.css is the Lantern brand identity (cool blue-gray), not the 2.1.0 amber", () => {
	// 3.1.0 replaced kenaz's torchlight-amber ramp with the palette its brand pack was
	// actually designed in. The old amber must not creep back: it is what the default
	// identity is built from, and having both means kenaz is invisible next to no-palette.
	const kenaz = declaredIn(TOKENS, '[data-palette="kenaz"]', "kenaz.css");
	assert.equal(kenaz["--accent-rgb"], "124 154 179", "kenaz accent must be the Lantern blue-gray");
	assert.equal(kenaz["--surface-2"], "#0a0d10", "kenaz surfaces must be the cool near-black ramp");
	assert.equal(kenaz["--on-accent"], "#0a0d10", "kenaz solid-button ink must be the cool near-black");

	const dflt = declaredIn(TOKENS, "html:not([data-palette])", "colors.css");
	assert.notEqual(kenaz["--accent-rgb"], dflt["--accent-rgb"], "kenaz must not render as the default identity");

	// The palette declares its own full ramp rather than deriving from :root — since 3.0.0
	// the no-palette state is warm, so inheriting would silently warm kenaz back up.
	for (const token of ["--surface-1", "--surface-3", "--text", "--border", "--control-border", "--accent-strong-rgb"]) {
		assert.ok(token in kenaz, `kenaz.css must declare ${token} itself, not inherit it`);
	}
	// Sora/Figtree come from :root on purpose; a --font-display here would be a silent reskin.
	assert.ok(!("--font-display" in kenaz), "kenaz.css must inherit the display face from :root, not declare its own");
});

test("hugin --border clears the library's 1.5:1 decorative-border floor against hugin --surface-2", () => {
	const hugin = declaredIn(TOKENS, '[data-palette="hugin"]', "hugin.css");
	const c = contrast(colorOf(hugin["--border"]), colorOf(hugin["--surface-2"]));
	assert.ok(c >= 1.5, `hugin --border (${hugin["--border"]}) vs --surface-2 (${hugin["--surface-2"]}) is ${c.toFixed(2)}:1 (needs >=1.5)`);
});

test("hugin --text/--border resolve from hugin.css itself, not _oled.css", () => {
	// hugin isn't in _oled.css's selector list (3.0.0 review fix) — if it ever ends up back
	// there, hugin.css's own values only win on import order, which is fragile to reorder.
	const oled = read("tokens/palettes/_oled.css");
	assert.ok(!/\[data-palette="hugin"\]/.test(oled), "_oled.css must not list hugin in its selector");
	const hugin = declaredIn(TOKENS, '[data-palette="hugin"]', "hugin.css");
	assert.equal(hugin["--text"], "#fbf7ef", "hugin.css must declare --text itself");
	assert.equal(hugin["--border"], "#2f3439", "hugin.css must declare --border itself");
});

test("hugin ground is cool slate — ember is the only warm element", () => {
	// v3 "ember on slate" (2026-08-31): the warm v2 ramp put surfaces, borders and
	// accent in one hue family and everything blended. The redesign keeps every
	// gray at its v2 contrast ratio but flips the cast cool: R <= G <= B, so the
	// ember accent is the sole warm element on screen. Direction, not exact hexes —
	// a retune stays cool or this fails.
	const hugin = declaredIn(TOKENS, '[data-palette="hugin"]', "hugin.css");
	for (const token of ["--surface-1", "--surface-2", "--surface-3", "--surface-4", "--surface-5", "--border", "--border-strong", "--border-soft", "--control-border"]) {
		const [r, g, b] = colorOf(hugin[token]);
		assert.ok(r <= g && g <= b, `hugin ${token} (${hugin[token]}) must be cool-cast (R<=G<=B), got ${r},${g},${b}`);
	}
	// The brand ember itself is pinned — the slate exists to serve it.
	assert.equal(hugin["--accent-rgb"], "214 106 48", "hugin --accent-rgb is brand ember and must not drift");
});

test("light ground is crisp near-neutral — never pink", () => {
	// 3.4.0: the shared light ramp carried a visible blue tint (--surface-5 was
	// #e2e8ee, B-R spread 12). Under a warm display shift (Night Light, or a
	// QD-OLED's ambient magenta cast) a blue-leaning gray lands in pink/lavender,
	// which is how "light mode looks pink on every palette" was reported: every
	// palette shares this one block. Near-neutral grays shift to warm paper
	// instead. Direction + a tint budget, not exact hexes: cool-cast (R<=G<=B)
	// with a blue spread no wider than 8, so the ramp can be retuned but never
	// drift saturated again.
	const light = declaredIn(TOKENS, ':root[data-theme="light"]', "colors.css");
	for (const token of ["--surface-1", "--surface-2", "--surface-3", "--surface-4", "--surface-5"]) {
		const [r, g, b] = colorOf(light[token]);
		assert.ok(r <= g && g <= b, `light ${token} (${light[token]}) must be cool-cast (R<=G<=B), got ${r},${g},${b}`);
		assert.ok(b - r <= 8, `light ${token} (${light[token]}) blue spread is ${b - r} (max 8 — tint reads as color on light surfaces)`);
	}
});

test("light accent washes are neutral-first — a warm accent can never read salmon", () => {
	// The dark formula (accent at 14–16% alpha) is fine on black, but over a white
	// ground a warm accent's low-alpha wash lands in salmon (the old washes carried
	// an R-B excess of 19–25 on ember/amber/rust palettes). Light mode mixes a
	// small accent share into the gray ramp instead, so active/hover fills read as
	// warm-neutral gray. The floor: no light wash may exceed an R-B excess of 10,
	// for any palette's accent — cool accents pass trivially, which is the point.
	for (const { label, map } of paletteContexts(TOKENS).filter((c) => c.theme === "light")) {
		for (const token of ["--accent-soft", "--accent-ghost"]) {
			const [r, , b] = tokenColor(map, token);
			assert.ok(r - b <= 10, `${label}: ${token} has R-B excess ${r - b} (max 10: reads salmon over a light ground)`);
		}
	}
});

test("light de-emphasized text still clears 4.5:1 on the white field", () => {
	// Pre-3.4.0 --text-faint (#6f7b87) measured 4.32:1 on #ffffff — under AA for
	// the smallest text it decorates. Floor, not equality: darkening passes.
	const light = declaredIn(TOKENS, ':root[data-theme="light"]', "colors.css");
	for (const token of ["--text-muted", "--text-faint"]) {
		const c = contrast(colorOf(light[token]), [255, 255, 255]);
		assert.ok(c >= 4.5, `light ${token} (${light[token]}) vs --surface-2 white is ${c.toFixed(2)}:1 (needs >=4.5)`);
	}
});

test("shadows are tuned per theme — the dark blurs never land on a light page", () => {
	// shadows.css shipped one dark-tuned set (blacks at 16–24% with 24–40px
	// blurs); on white those render as gray smears. The light theme carries its
	// own lighter, tighter set under the same selector pair colors.css uses.
	const css = read("tokens/shadows.css");
	assert.match(css, /:root\[data-theme="light"\],\nbody\.light \{/, "shadows.css must carry a light-theme override block");
	const light = declaredIn(TOKENS, ':root[data-theme="light"]', "shadows.css");
	for (const token of ["--shadow-xs", "--shadow-sm", "--shadow-md"]) {
		assert.ok(token in light, `light shadow block must redefine ${token}`);
	}
});

test("hugin folds in the brand typography weights", () => {
	// Brand pack ships Space Grotesk 700 + Figtree 400/500/600 only. Root's
	// --weight-display: 600 has no Space Grotesk face (faux-bold render), and the
	// browser default 700 for th/strong/b has no Figtree face. Both fixes lived as
	// local overrides in hugin-web/main.css — folded into the palette here.
	const css = read("tokens/palettes/hugin.css");
	const hugin = declaredIn(TOKENS, '[data-palette="hugin"]', "hugin.css");
	assert.equal(hugin["--weight-display"], "700", "hugin.css must set --weight-display to Space Grotesk's bundled 700");
	assert.match(
		css,
		/\[data-palette="hugin"\] th,\s*\[data-palette="hugin"\] strong,\s*\[data-palette="hugin"\] b \{[^}]*font-weight: 600/,
		"hugin.css must pin th/strong/b to Figtree's bundled 600",
	);
});

test("type skins exist, scope via data-typeskin, and are imported", () => {
	const index = read("tokens/palettes/index.css");
	for (const [file, display] of [
		["fraunces.css", "Fraunces"],
		["instrument.css", "Instrument Serif"],
		["nordic.css", "Schibsted Grotesk"],
	]) {
		const css = read(`tokens/palettes/${file}`);
		const skin = file.replace(".css", "");
		assert.ok(css.includes(`[data-typeskin="${skin}"]`), `${file} must scope via data-typeskin`);
		assert.ok(css.includes(`"${display}"`), `${file} must set display font ${display}`);
		assert.ok(index.includes(`./${file}`), `palettes/index.css must import ${file}`);
	}
	for (const file of ["fraunces.css", "instrument.css"]) {
		assert.match(
			read(`tokens/palettes/${file}`),
			/h3,\n\[data-typeskin="[a-z]+"\] h4 \{\n\tfont-family: var\(--font-sans\);/,
			`${file} must return h3/h4 to the body sans (serif reads poorly small)`,
		);
	}
	assert.ok(read("tokens/palettes/nordic.css").includes("Atkinson Hyperlegible Next"), "nordic must set the hyperlegible body");
});

test("every palette's lead typeface is actually bundled", () => {
	// A stack may fall back to system faces, but the FIRST quoted family is the
	// documented identity — it must have an @font-face, or it silently never renders (#9).
	const faces = [...read("tokens/typography.css").matchAll(/font-family:\s*"([^"]+)"/g)].map((m) => m[1]);
	const palettes = readdirSync(join(DS, "tokens", "palettes")).filter((f) => f.endsWith(".css"));
	for (const file of palettes) {
		for (const [, name, lead] of read(`tokens/palettes/${file}`).matchAll(/(--font-[a-z-]+):\s*"([^"]+)"/g)) {
			assert.ok(faces.includes(lead), `${file}: ${name} leads with "${lead}", which has no bundled @font-face`);
		}
	}
	assert.ok(!read("tokens/palettes/daily.css").includes("Inter"), "daily.css must not reference the unbundled Inter");
});

test("nothing overrides the root font size, so rem floors are real px", () => {
	// The 44px figure above holds only while 1rem === 16px. An html { font-size } anywhere in
	// the bundle would rescale every control floor without changing a single min-height value.
	for (const file of ["base/reset.css", "base/base.css", "tokens/typography.css"]) {
		assert.ok(
			!/(?:^|\s|,)html[^{]*\{[^}]*font-size/s.test(read(file)),
			`${file} sets a root font-size, which invalidates every rem-based touch-target floor`,
		);
	}
});

test("icons: every icon is a decorative currentColor inline SVG on the 24 grid", async () => {
	const { icon, ICON_NAMES } = await import(pathToFileURL(join(DS, "components", "icons.js")).href);
	assert.ok(ICON_NAMES.length >= 13, `expected the 13 promoted icons, got ${ICON_NAMES.length}`);
	for (const name of ICON_NAMES) {
		const svg = icon(name);
		assert.match(svg, /^<svg class="icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" /, `${name}: default box is 20px on the 24 grid, inheriting color`);
		assert.ok(svg.includes('aria-hidden="true"'), `${name}: must be decorative`);
		assert.ok(svg.includes('focusable="false"'), `${name}: must not be a tab stop`);
		assert.ok(!/(?:stroke|fill)="(?!currentColor|none)/.test(svg), `${name}: no hard-coded color — every icon follows the control it sits in`);
	}
	// A typo renders nothing rather than throwing inside a view template.
	assert.equal(icon("no-such-icon"), "");
	// Stroke thins as the box grows, so a 48px empty-state icon is not a heavier 20px one.
	assert.match(icon("plus"), /stroke-width="1\.75"/);
	assert.match(icon("plus", { size: 48 }), /width="48" height="48"[^>]*stroke-width="1\.25"/);
	assert.match(icon("plus", { size: 48, strokeWidth: 2 }), /stroke-width="2"/, "an explicit strokeWidth wins");
});

test("icons: the .icon rule is bundled and buttons space an icon from their label", () => {
	assert.match(read("components/index.css"), /@import "\.\/icon\.css";/, "icon.css must be imported by components/index.css");
	// Block, not inline: an inline SVG sits on the text baseline and a line-height can
	// push it off the control's center. No shrink: the icon keeps its box when the label wraps.
	assert.match(read("components/icon.css"), /\.icon \{[^}]*display: block;[^}]*flex-shrink: 0;/s);
	// Flex containers drop whitespace-only text nodes, so without a gap an icon and its
	// label touch.
	assert.match(read("components/button.css"), /\.btn \{[^}]*gap: var\(--space-2\);/s);
});

test("file picker: the input is off screen but focusable, and the ring moves to its label", () => {
	const css = read("components/input.css");
	const hidden = css.match(/\.file-input-hidden \{([^}]*)\}/s)?.[1];
	assert.ok(hidden, "input.css must define .file-input-hidden");
	// Off screen via clip-path: display:none and visibility:hidden would both drop the
	// input from the tab order, and the keyboard with it.
	assert.match(hidden, /clip-path: inset\(50%\);/);
	assert.doesNotMatch(hidden, /display: none|visibility: hidden/);
	// The element actually focused is invisible, so the ring must show on the label —
	// with the same ring base.css gives every other control, and a forced-colors fallback.
	assert.match(css, /\.file-input-hidden:focus-visible \+ \.file-input-label \{[^}]*outline: 2px solid var\(--accent-strong\);[^}]*box-shadow: var\(--shadow-focus\);/s);
	assert.match(css, /forced-colors: active[^}]*\{\s*\.file-input-hidden:focus-visible \+ \.file-input-label \{[^}]*outline: 2px solid CanvasText;/s);
	assert.match(css, /\.file-input-hidden:disabled \+ \.file-input-label \{[^}]*cursor: not-allowed;/s);
});

test("toggle buttons: the pressed state differs by edge weight, not only hue", () => {
	const css = read("components/button.css");
	const pressed = css.match(/\.btn\[aria-pressed="true"\] \{([^}]*)\}/s)?.[1];
	assert.ok(pressed, 'button.css must style .btn[aria-pressed="true"]');
	assert.match(pressed, /box-shadow: inset 0 0 0 1px var\(--accent\);/);
	// :focus-visible is listed too, or its halo outranks the reset and keeps the theme's color.
	assert.match(css, /forced-colors: active[^}]*\{\s*\.btn\[aria-pressed="true"\],\s*\.btn\[aria-pressed="true"\]:focus-visible \{[^}]*background: Highlight;[^}]*box-shadow: none;/s);
	// Same specificity as the variants and :hover, so it must come after them.
	assert.ok(css.indexOf('.btn[aria-pressed="true"]') > css.indexOf(".btn-danger {"), "pressed rule must follow the variants");
});

// A flag is an <img> source, which already cannot run a script, but the test
// pins the files themselves: nothing executable, nothing embedded, nothing
// remote. Pure so the red case below can run it on a fixture string.
export function flagIsSafe(svgText) {
	return !/<script|<foreignObject|href="http|\son[a-z]+=/i.test(svgText);
}

test("flags: every bundled SVG is inert, and the check goes red on a script fixture", () => {
	const dir = join(DS, "assets", "flags");
	const files = readdirSync(dir).filter((f) => f.endsWith(".svg"));
	assert.ok(files.length >= 8, `expected the eight default-currency flags, got ${files.length}`);
	for (const file of files) {
		assert.ok(flagIsSafe(read(join("assets", "flags", file))), `assets/flags/${file} carries a script, a foreignObject, a remote href or an on* handler`);
	}
	assert.ok(existsSync(join(dir, "LICENSE")), "assets/flags/LICENSE (circle-flags, MIT) must ship with the flags");
	// The red case: a fixture with each forbidden pattern fails the check.
	assert.equal(flagIsSafe('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), false);
	assert.equal(flagIsSafe('<svg><foreignObject><div>x</div></foreignObject></svg>'), false);
	assert.equal(flagIsSafe('<svg><use href="http://evil.example/x.svg#a"/></svg>'), false);
	assert.equal(flagIsSafe('<svg onload="alert(1)"><circle r="1"/></svg>'), false);
	assert.equal(flagIsSafe('<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>'), true, "the xmlns URL alone is not a remote href");
});

test("picker: rows keep the 44px floor, the trigger gets a focus ring, and the list scrolls instead of clipping", () => {
	const css = read("components/picker.css");
	assert.match(read("components/index.css"), /@import "\.\/picker\.css";/, "picker.css must be imported by components/index.css");
	const row = css.match(/\.picker-row \{([^}]*)\}/s)?.[1];
	assert.ok(row, "picker.css must define .picker-row");
	assert.match(row, /min-block-size: var\(--control-height\);/, ".picker-row must take the 44px floor from --control-height");
	// Browsers do not all draw a ring on <summary>, so the DS restates its own.
	assert.match(css, /summary:focus-visible \{[^}]*outline: 2px solid var\(--accent-strong\);/s);
	// Safari still draws the disclosure triangle unless the pseudo-element is hidden.
	assert.match(css, /summary::-webkit-details-marker \{[^}]*display: none;/s);
	// A cap with scroll, never a fixed height: at 200% text size the rows grow.
	const list = css.match(/\.picker-list \{([^}]*)\}/s)?.[1];
	assert.match(list, /max-block-size:/);
	assert.match(list, /overflow-y: auto;/);
	assert.doesNotMatch(list, /(?:^|[^-])block-size:\s*[\d.]+(?:rem|px)/);
	// Forced colors: the active row uses the same Highlight pattern as aria-pressed.
	assert.match(css, /forced-colors: active[^}]*\{\s*\.picker-row\[aria-current\] \{[^}]*background: Highlight;/s);
	// The script is a classic self-installing IIFE guarded against a double install.
	const js = read("components/picker.js");
	assert.doesNotMatch(js, /^\s*(?:import|export)\s/m, "picker.js must stay a classic script");
	assert.match(js, /pickerWired/);
	assert.match(js, /addEventListener\(\s*"toggle"[\s\S]*?true,?\s*\)/, "toggle does not bubble, so it must be caught in the capture phase");
});

test("picker: a row's radius follows the nested-radius rule inside the list", () => {
	// DESIGN.md (Components > Cards): an inner element gets the outer radius minus
	// (padding + border), never less than --radius-xs. Once that gap reaches the
	// outer radius, the inner element keeps its own token (--radius-sm for a row,
	// which is a button). Token values are rem; 1rem = 16px.
	const tokenPx = (file, name) => {
		const rem = read(`tokens/${file}`).match(new RegExp(`${name}:\\s*([\\d.]+)rem;`))?.[1];
		assert.ok(rem, `tokens/${file} must define ${name} in rem`);
		return Number(rem) * 16;
	};
	const pick = (block, re, what) => {
		const value = block.match(re)?.[1];
		assert.ok(value, `${what} must match ${re}`);
		return value;
	};
	const css = read("components/picker.css");
	const list = css.match(/^\.picker-list \{([^}]*)\}/m)?.[1];
	const row = css.match(/^\.picker-row \{([^}]*)\}/m)?.[1];
	assert.ok(list, "picker.css must define .picker-list");
	assert.ok(row, "picker.css must define .picker-row");
	const outer = tokenPx("radius.css", pick(list, /border-radius: var\((--radius-[a-z]+)\);/, ".picker-list border-radius"));
	const padding = tokenPx("spacing.css", pick(list, /padding: var\((--space-\d+)\);/, ".picker-list padding (one token)"));
	const border = Number(pick(list, /border: (\d+)px solid/, ".picker-list border (px width)"));
	const gap = padding + border;
	const expected = gap >= outer ? tokenPx("radius.css", "--radius-sm") : Math.max(outer - gap, tokenPx("radius.css", "--radius-xs"));
	const actual = tokenPx("radius.css", pick(row, /border-radius: var\((--radius-[a-z]+)\);/, ".picker-row border-radius"));
	assert.equal(actual, expected, `.picker-row radius must be ${expected}px (list radius ${outer}px, gap ${gap}px = padding ${padding} + border ${border})`);
});

test("icons: the pickers' triggers exist in the set", async () => {
	const { ICON_NAMES } = await import(pathToFileURL(join(DS, "components", "icons.js")).href);
	for (const name of ["globe", "sun", "moon", "check"]) {
		assert.ok(ICON_NAMES.includes(name), `icons.js must export ${name}`);
	}
});

test("preferences: invalid values are removed on read, System removes the key, storage failures do not propagate", async () => {
	const { readPreference, writePreference, systemTheme } = await import(pathToFileURL(join(DS, "theme", "preferences.js")).href);
	const THEMES = ["light", "dark"];
	const store = new Map();
	const calls = [];
	globalThis.localStorage = {
		getItem: (k) => (store.has(k) ? store.get(k) : null),
		setItem: (k, v) => { calls.push(["set", k, v]); store.set(k, String(v)); },
		removeItem: (k) => { calls.push(["remove", k]); store.delete(k); },
	};
	try {
		// A valid value reads back; an invalid one is removed and reads as System.
		store.set("theme", "dark");
		assert.equal(readPreference("theme", THEMES), "dark");
		store.set("theme", "system");
		assert.equal(readPreference("theme", THEMES), null);
		assert.equal(store.has("theme"), false, 'a stored "system" is removed on first read');
		assert.equal(readPreference("theme", THEMES), null, "an absent key is System");
		// The System row writes "" which removes the key; a choice stores it.
		writePreference("theme", "light");
		assert.equal(store.get("theme"), "light");
		writePreference("theme", "");
		assert.equal(store.has("theme"), false, "System removes the key rather than storing a string");
		writePreference("lang", null);
		assert.deepEqual(calls.at(-1), ["remove", "lang"]);
		// Safari private mode: setItem throws. Nothing propagates.
		globalThis.localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
		assert.doesNotThrow(() => writePreference("theme", "dark"));
		globalThis.localStorage.getItem = () => { throw new Error("SecurityError"); };
		assert.equal(readPreference("theme", THEMES), null);
		// No matchMedia in Node: dark, the DS default.
		assert.equal(systemTheme(), "dark");
	} finally {
		delete globalThis.localStorage;
	}
});

// A quoted string that starts with a capital letter followed by lower case is a
// word a person reads. Comments are stripped first, so the docs can show the
// "Theme: Dark" format. Returns the first offender or null.
export function userFacingStrings(js) {
	const code = js.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
	return code.match(/["'][A-Z][a-z][^"']*["']/)?.[0] ?? null;
}

test("theme: data-theme-set is the standard, data-theme-toggle is kept and deprecated, the snippet resolves System", () => {
	const toggle = read("theme/theme-toggle.js");
	assert.match(toggle, /\[data-theme-set\]/);
	assert.match(toggle, /\[data-theme-toggle\]/, "the deprecated attribute must keep working until 4.0.0");
	assert.match(toggle, /removed in DS 4\.0\.0/);
	assert.match(toggle, /removeItem\("theme"\)/, "System must remove the key, not store a string");
	assert.match(toggle, /prefers-color-scheme: light/);
	assert.doesNotMatch(toggle, /^\s*(?:import|export)\s/m, "theme-toggle.js must stay a classic script");
	// v3: pressed state and the status line, with no words of its own.
	assert.match(toggle, /button\[data-theme-set\]\[aria-pressed\]/, "pressed state is opt-in by the attribute");
	assert.match(toggle, /setAttribute\("aria-pressed"/);
	assert.match(toggle, /querySelectorAll\("\[data-theme-status\]"\)/, "every status element gets the line: a page may hold a hidden live region and a visible echo");
	assert.match(toggle, /themeWired/, "guarded against a double install, like picker.js and tooltip.js");
	assert.match(toggle, /\.textContent = /, "the status line is written with textContent, never innerHTML");
	assert.doesNotMatch(toggle, /innerHTML/);
	assert.equal(userFacingStrings(toggle), null, `theme-toggle.js must hold no user-facing strings, found ${userFacingStrings(toggle)}`);
	// The red case: a line with a capitalized quoted word fails the check.
	assert.equal(userFacingStrings('status.textContent = "Theme: " + name;'), '"Theme: "');
	assert.equal(userFacingStrings("var label = 'Dark';"), "'Dark'");
	assert.equal(userFacingStrings('addEventListener("DOMContentLoaded", mark); var q = "(prefers-color-scheme: light)";'), null, "event names and media queries are not words a person reads");
	const snippet = read("theme/theme-init-snippet.html");
	assert.match(snippet, /<meta name="color-scheme" content="dark light" \/>/);
	assert.match(snippet, /prefers-color-scheme: light/);
	assert.match(snippet, /removeItem\("theme"\)/, "an invalid stored theme is removed on first read");
	assert.doesNotMatch(snippet, /getItem\("theme"\) \|\| "dark"/, "dark is no longer the stored default");
});

test("gallery sidebar: the theme group uses data-theme-set with aria-pressed, nothing in the gallery uses the deprecated data-theme-toggle", () => {
	const index = read("gallery/index.html");
	for (const value of ["system", "light", "dark"]) {
		assert.match(index, new RegExp(`<button class="btn btn-ghost" data-theme-set="${value}" aria-pressed="false" type="button">`), `sidebar needs a ${value} button`);
	}
	assert.match(index, /class="gallery-themes" role="group" aria-label="Theme"/, "the three buttons are one labeled group");
	for (const file of ["gallery/index.html", "gallery/app.js", "gallery/gallery.css", "gallery/sections.js"]) {
		assert.doesNotMatch(read(file), /data-theme-toggle/, `${file} must not use the deprecated attribute`);
	}
	assert.doesNotMatch(read("gallery/app.js"), /aria-pressed/, "theme-toggle.js v3 is the only writer of aria-pressed");
	assert.doesNotMatch(read("gallery/app.js"), /\.gallery-themes/, "app.js no longer syncs the sidebar; v3 marks it");
});

test("icons: monitor joins sun and moon for the theme pill, fifteen icons in the set", async () => {
	const { ICON_NAMES, icon } = await import(pathToFileURL(join(DS, "components", "icons.js")).href);
	assert.ok(ICON_NAMES.includes("monitor"), "icons.js must export monitor");
	assert.equal(ICON_NAMES.length, 15, `the set is fifteen icons, got ${ICON_NAMES.length}: ${ICON_NAMES.join(", ")}`);
	assert.match(icon("monitor"), /<rect /, "monitor is a screen on a stand");
});

test("brand marks: filled currentColor SVGs with provenance, inert, and an unknown name renders nothing", async () => {
	const { BRAND_NAMES, brandIcon } = await import(pathToFileURL(join(DS, "components", "brand-icons.js")).href);
	assert.deepEqual([...BRAND_NAMES], ["github"], "3.11.0 ships github only");
	assert.ok(Object.isFrozen(BRAND_NAMES));
	const source = read("components/brand-icons.js");
	for (const name of BRAND_NAMES) {
		const markup = brandIcon(name);
		assert.match(markup, /^<svg class="icon" width="20" height="20" viewBox="0 0 \d+ \d+" fill="currentColor" aria-hidden="true" focusable="false">/, `${name} must be a decorative currentColor mark on the .icon class`);
		assert.doesNotMatch(markup, /stroke=/, `${name} is filled, not a stroke icon`);
		assert.ok(flagIsSafe(markup), `${name} carries a script, a foreignObject, a remote href or an on* handler`);
		assert.match(brandIcon(name, { size: 16 }), /width="16" height="16"/);
		// Provenance travels with the mark: source, license, logo guidelines, checked date.
		const block = source.match(new RegExp(`\\* ${name}:[\\s\\S]*?\\*/`))?.[0];
		assert.ok(block, `${name} needs a comment block starting "* ${name}:"`);
		assert.match(block, /Source: https:\/\/\S+/, `${name}: Source URL`);
		assert.match(block, /License: \S+, https:\/\/\S+/, `${name}: license name and URL`);
		assert.match(block, /Logo guidelines: https:\/\/\S+/, `${name}: logo guidelines URL`);
		assert.match(block, /Checked: \d{4}-\d{2}-\d{2}/, `${name}: checked date`);
	}
	assert.match(source, /Permission is hereby granted, free of charge/, "the MIT notice travels with the Octicons mark");
	assert.equal(brandIcon("nope"), "");
	assert.equal(brandIcon(""), "");
	assert.equal(brandIcon("constructor"), "", "a prototype name is not a mark");
});

test("VERSION is 3.16.0 and README documents the identity, the icon set, the file picker, toggle buttons, the pickers, the Tailwind bridge, the layout primitives, the site footer and DESIGN.md", () => {
	assert.equal(read("VERSION").trim(), "3.16.0");
	const readme = read("README.md");
	for (const needle of ["Sora", "Figtree", "data-typeskin", "fraunces", "instrument", "nordic", "Daily", "hugin", "classic", "graphite", "kenaz", "icons.js", "file-input-hidden", "aria-pressed", "picker.js", "preferences.js", "data-theme-set", "circle-flags", "tailwind.css", "@theme inline", "--color-input", "shadow-ring", "control-row", "switcher", "row-list", "card-grid", "--control-height", "data-align", "layout-audit", "site-footer", "theme-pill", "tooltip.js", "brand-icons.js", "data-theme-status", "data-tips", "Icons or text", "DESIGN.md", "design-md.source.md"]) {
		assert.ok(readme.includes(needle), `README should mention ${needle}`);
	}
	assert.match(read("CHANGELOG.md"), /^## 3\.11\.0 \(2026-11-09\)$/m, "CHANGELOG must carry the 3.11.0 entry");
	assert.match(read("CHANGELOG.md"), /^## 3\.14\.0 \(\d{4}-\d{2}-\d{2}\)$/m, "CHANGELOG must carry the 3.14.0 entry");
	const version = read("VERSION").trim();
	assert.ok(new RegExp(`^## ${version.replaceAll(".", "\\.")} \\(\\d{4}-\\d{2}-\\d{2}\\)$`, "m").test(read("CHANGELOG.md")), `CHANGELOG must carry the ${version} entry`);
	const rules = read("docs/component-rules.md");
	assert.match(rules, /## Icons or text/);
	assert.match(rules, /A safety, legal or trust link is always text/);
	assert.match(rules, /except brand marks from `brand-icons\.js`/);
	for (const block of rules.split(/^## /m).slice(1)) {
		const name = block.split(/\r?\n/)[0];
		for (const line of ["**Do:**", "**Don't:**", "**WCAG:**", "**States:**", "**Ratio:**"]) {
			assert.ok(block.includes(`- ${line}`), `component-rules § ${name} needs a ${line} line`);
		}
	}
});

test("tailwind bridge: every var() resolves to a DS token, index.css leaves it out, the dark variant keys on data-theme", () => {
	const bridge = read("tokens/tailwind.css");
	const declared = new Set();
	for (const file of readdirSync(join(DS, "tokens")).filter((f) => f.endsWith(".css") && f !== "tailwind.css")) {
		for (const [, name] of read(`tokens/${file}`).matchAll(/(--[a-z0-9-]+):/g)) declared.add(name);
	}
	const used = [...bridge.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]);
	assert.ok(used.length >= 40, `expected the full mapping, got ${used.length} var() references`);
	for (const name of used) assert.ok(declared.has(name), `${name} is referenced by tailwind.css but declared in no tokens/*.css`);

	assert.match(bridge, /^@theme inline \{/m, "the mapping must be one @theme inline block");
	assert.match(bridge, /--color-\*: initial;/, "Tailwind's default palette must be reset before the mapping");
	assert.match(bridge, /^@custom-variant dark \(&:where\(\[data-theme="dark"\], \[data-theme="dark"\] \*\)\);$/m, "dark variant must key on html[data-theme], not .dark");
	assert.ok(!bridge.includes(".dark"), "no .dark class anywhere in the bridge");
	for (const bare of ["--background:", "--primary:", "--radius:", "--radius-sm:", "--font-sans:", "--shadow-focus:"]) {
		assert.ok(!bridge.includes(bare), `${bare} must not be declared by the bridge (collides or self-references)`);
	}
	for (const [tw, ds] of [
		["--color-background", "--page-bg"],
		["--color-primary", "--accent-solid"],
		["--color-primary-foreground", "--on-accent"],
		["--color-input", "--control-border"],
		["--color-ring", "--accent-strong"],
		["--color-accent", "--accent-ghost"],
		["--color-brand-secondary", "--secondary"],
		["--font-heading", "--font-display"],
		["--shadow-ring", "--shadow-focus"],
	]) {
		assert.ok(bridge.includes(`${tw}: var(${ds});`), `${tw} must map to ${ds}`);
	}
	assert.ok(!read("tokens/index.css").includes("tailwind"), "tokens/index.css must not import the bridge; the scaffold entry does");
});

test("shipped CSS never uses @import url(): Tailwind's bundler leaves that form in place and the browser drops it", () => {
	const shipped = ["tokens", "base", "primitives", "components", "compositions", "utilities", "theme"];
	const offenders = [];
	const walk = (dir) => {
		for (const entry of readdirSync(join(DS, dir), { withFileTypes: true })) {
			const rel = `${dir}/${entry.name}`;
			if (entry.isDirectory()) walk(rel);
			else if (rel.endsWith(".css") && /@import\s+url\(/.test(read(rel))) offenders.push(rel);
		}
	};
	for (const dir of shipped) walk(dir);
	assert.deepEqual(offenders, []);
});

test("tooltip: pointer devices only, hidden by data-tips after the show rule, bordered in forced colors, no motion, dismissal script is delegated", () => {
	const css = read("components/tooltip.css");
	assert.match(read("components/index.css"), /@import "\.\/tooltip\.css";/, "tooltip.css must be imported by components/index.css");
	assert.match(css, /\.tip-host \{[^}]*position: relative;/s);
	assert.match(css, /\.tip \{[^}]*display: none;[^}]*position: absolute;/s);
	// The gap is the tip's own padding, so the pointer can cross onto the bubble (WCAG 1.4.13 hoverable).
	assert.match(css, /\.tip \{[^}]*padding-block-start: var\(--space-2\);/s);
	assert.doesNotMatch(css, /pointer-events: none/, "the bubble must stay hoverable");
	for (const name of ["tip-above", "tip-start", "tip-end", "tip-bubble"]) assert.match(css, new RegExp(`\\.${name} \\{`), `tooltip.css must define .${name}`);
	// Hover is gated to pointer devices; focus is not, because a tap never yields :focus-visible on a button.
	const pointerAt = css.indexOf("@media (hover: hover) and (pointer: fine)");
	assert.ok(pointerAt > 0, "hover tips show only under (hover: hover) and (pointer: fine)");
	const pointer = css.slice(pointerAt, css.indexOf("}", css.indexOf("display: block;", pointerAt)) + 2);
	assert.match(pointer, /\.tip-host:hover > \.tip \{[^}]*display: block;/s);
	assert.doesNotMatch(pointer, /focus-visible/, "focus shows a tip on every device");
	const focusAt = css.indexOf(".tip-host:focus-visible > .tip {");
	assert.ok(focusAt > 0 && focusAt < pointerAt, "the focus rule sits outside the pointer media query");
	assert.match(css.slice(focusAt), /^\.tip-host:focus-visible > \.tip \{[^}]*display: block;/s);
	// The hide rule must match the show rules' specificity (0,3,0) and come after both, or Escape never wins.
	const hiddenAt = css.indexOf('[data-tips="hidden"] .tip-host > .tip {');
	assert.ok(hiddenAt > css.indexOf(".tip-host:hover > .tip {"), "the hide rule comes after the hover rule");
	assert.match(css.slice(hiddenAt), /^\[data-tips="hidden"\] \.tip-host > \.tip \{[^}]*display: none;/s);
	assert.doesNotMatch(css, /\[data-tips="hidden"\] \.tip \{/, "a (0,2,0) hide rule loses to the (0,3,0) show rules");
	assert.match(css, /forced-colors: active[^{]*\{\s*(?:\/\*[^*]*\*\/\s*)?\.tip-bubble \{[^}]*border: 1px solid CanvasText;/s);
	assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ""), /transition|animation/, "nothing for prefers-reduced-motion to switch off");
	const js = read("components/tooltip.js");
	assert.doesNotMatch(js, /^\s*(?:import|export)\s/m, "tooltip.js must stay a classic script");
	assert.match(js, /tipsWired/, "guarded against a double install");
	assert.doesNotMatch(js, /preventDefault|stopPropagation/, "Escape must still reach picker.js");
	assert.match(js, /"mouseover"/, "mouseover bubbles, mouseenter does not");
	assert.match(js, /"focusin"/);
});

test("tooltip: anchor positioning behind @supports, scoped per host, flips, keeps the hover gap on both sides", () => {
	const css = read("components/tooltip.css");
	const supportsAt = css.indexOf("@supports (anchor-scope: all) and (position-area: block-end) and (position-visibility: anchors-visible) {");
	assert.ok(supportsAt > 0, "anchor positioning is gated on @supports, so older browsers keep the fallback rules");
	assert.ok(supportsAt > css.indexOf(".tip-end {") && supportsAt > css.indexOf(".tip {"), "the anchor block comes after the fallback rules it overrides at equal specificity");
	const block = css.slice(supportsAt);
	assert.match(block, /\.tip-host \{[^}]*anchor-name: --tip-host;[^}]*anchor-scope: --tip-host;/s, "every host shares one anchor name, so each must scope it");
	assert.match(block, /\.tip,\s*\.tip-above,\s*\.tip-start,\s*\.tip-end \{[^}]*position: fixed;/s, "fixed, so the tip is placed against the viewport and can flip");
	for (const decl of ["position-anchor: --tip-host;", "position-area: block-end;", "position-try-fallbacks: flip-block;", "inset: auto;", "translate: none;", "padding-block: var(--space-2);"]) {
		assert.ok(block.includes(decl), `anchor block must set ${decl}`);
	}
	assert.match(block, /\.tip-above \{[^}]*position-area: block-start;/s, "tip-above sets the preferred side");
	// A transform on the host makes it the fixed tip's containing block, which puts the tip on the control.
	assert.match(block, /\.btn\.tip-host:active \{[^}]*transform: none;/s, "a pressed .btn host drops its press scale");
	assert.ok(block.includes("position-visibility: anchors-visible;"), "a tip hides when its host scrolls out of view");
});

test("theme pill: inset outline, 44 px round buttons, pressed ring in --text, Highlight fill in forced colors", () => {
	const css = read("components/theme-pill.css");
	assert.match(read("components/index.css"), /@import "\.\/theme-pill\.css";/, "theme-pill.css must be imported by components/index.css");
	assert.match(css, /\.theme-pill \{[^}]*display: inline-flex;[^}]*border-radius: var\(--radius-pill\);[^}]*box-shadow: inset 0 0 0 1px var\(--border\);/s);
	const btn = css.match(/\.theme-pill-btn \{([^}]*)\}/s)?.[1];
	assert.ok(btn, "theme-pill.css must define .theme-pill-btn");
	for (const decl of ["inline-size: var(--control-height);", "min-block-size: var(--control-height);", "border-radius: var(--radius-pill);", "color: var(--text-muted);"]) assert.ok(btn.includes(decl), `.theme-pill-btn needs ${decl}`);
	assert.match(css, /\.theme-pill-btn\[aria-pressed="true"\] \{[^}]*color: var\(--text\);[^}]*box-shadow: inset 0 0 0 1px var\(--text\);/s);
	// The focus ring is also a box-shadow (base.css); a pressed button keeps its ring under it.
	assert.match(css, /\.theme-pill-btn\[aria-pressed="true"\]:focus-visible \{[^}]*inset 0 0 0 1px var\(--text\),\s*var\(--shadow-focus\);/s);
	const forced = css.slice(css.indexOf("@media (forced-colors: active)"));
	assert.match(forced, /\.theme-pill \{[^}]*outline: 1px solid CanvasText;/s);
	assert.match(forced, /\.theme-pill-btn\[aria-pressed="true"\] \{[^}]*forced-color-adjust: none;[^}]*background: Highlight;[^}]*color: HighlightText;/s);
	assert.doesNotMatch(forced, /\.theme-pill-btn\[aria-pressed="true"\] \{[^}]*outline/s, "pressed is a fill, never an outline, so it cannot pass for the focus ring");
});

test("site footer: a stack below 1024 px, a wrapping row from min-width: 1024px, label and note in one small uppercase style, the bar is a control row", () => {
	const css = read("compositions/site-footer.css");
	assert.match(read("compositions/index.css"), /@import "\.\/site-footer\.css";/, "site-footer.css must be imported by compositions/index.css");
	assert.match(css, /\.site-footer-row \{[^}]*display: flex;[^}]*flex-direction: column;/s);
	assert.match(css, /\.site-footer-label,\n\.site-footer-note \{[^}]*font-size: 0\.75rem;[^}]*line-height: 1rem;[^}]*text-transform: uppercase;[^}]*letter-spacing: 0\.14em;[^}]*color: var\(--text-muted\);/s);
	assert.doesNotMatch(css, /\.site-footer-label,\n\.site-footer-note \{[^}]*font-weight/s, "the label keeps --weight-label from base.css, which is how it stands off from the links");
	assert.match(css, /\.site-footer-note > span \{[^}]*display: block;/s, "the note is two short lines");
	for (const control of ["site-footer-link", "site-footer-mark"]) assert.match(css, new RegExp(`\\.${control} \\{[^}]*min-block-size: var\\(--control-height\\);`, "s"), `.${control} is a 44 px target`);
	assert.match(css, /\.site-footer-bar > \.theme-pill \{[^}]*margin-inline-start: auto;/s, "the pill sits at the end of the bar, also on a wrapped line");
	assert.match(css, /\.site-footer-bar > \.site-footer-mark:first-child \{[^}]*margin-inline-start: -0\.75rem;/s, "the first mark's glyph lines up with the text above");
	const wideAt = css.indexOf("@media (min-width: 1024px)");
	assert.ok(wideAt > 0, "one min-width: 1024px block");
	const wide = css.slice(wideAt);
	assert.match(wide, /\.site-footer-row \{[^}]*flex-direction: row;[^}]*flex-wrap: wrap;[^}]*justify-content: space-between;/s);
	assert.match(wide, /\.site-footer-lead \{[^}]*flex: none;[^}]*max-inline-size: 17rem;/s);
	assert.match(wide, /\.site-footer-note,\n\t\.site-footer-bar \{[^}]*flex: none;/s, "every group except the nav wraps whole");
	assert.match(wide, /\.site-footer-label \{[^}]*clip: rect\(0, 0, 0, 0\);/s, "the label is visually hidden from 1024 px and still names the nav");
	assert.match(wide, /\.site-footer-bar > \.site-footer-mark:first-child \{[^}]*margin-inline-start: 0;/s);
	assert.doesNotMatch(css, /@media[^{]*max-width/);
	assert.doesNotMatch(css, /\.site-footer-row[^{]*\{[^}]*min-block-size|\.site-footer-row[^{]*\{[^}]*block-size:/s, "the outer row makes no height promise");
	assert.match(css, /markedsføringsloven § 7/, "the note rule travels with the markup");
	assert.match(css, /omits the nav/, "a project with no text links omits the nav, label included");
});

test("gallery: a Footer panel with a live pill that reads its pressed state from preferences, a visible status line, tooltip.js loaded, brand marks on window", () => {
	const sections = read("gallery/sections.js");
	const panel = sections.match(/id: "footer",[\s\S]*?\n  \},\n/)?.[0];
	assert.ok(panel, "sections.js needs a footer section");
	assert.match(panel, /preferences\.readPreference\("theme", preferences\.THEMES\)/, "a panel rendered after load marks the pill itself; v3 takes over from the next event");
	assert.match(panel, /aria-pressed="\$\{/, "aria-pressed is rendered from the stored preference");
	for (const needle of ['class="site-footer"', 'class="site-footer-row" data-tips', 'data-align="label"', 'class="site-footer-bar control-row"', 'brandIcon("github")', 'class="theme-pill" role="group" aria-label="Theme"', "tip-start", "tip-end", "No analytics.", "No cookies."]) {
		assert.ok(panel.includes(needle), `the Footer panel needs ${needle}`);
	}
	assert.match(panel, /\["light", "sun", "Light"\],\s*\["system", "monitor", "System"\],\s*\["dark", "moon", "Dark"\]/, "light, system, dark: the pill reads as a scale");
	// One live region per page, in the first HTML; the panel's line is a visible echo with no role.
	assert.match(panel, /<p class="gallery-theme-status" data-theme-status><\/p>/, "the visible echo carries the attribute and no role");
	assert.doesNotMatch(panel, /role="status"/, "the panel is innerHTML after load, so it holds no live region");
	const index = read("gallery/index.html");
	assert.match(index, /<p class="sr-only" role="status" data-theme-status><\/p>/, "the live region sits in the first HTML, in the sidebar");
	assert.ok(index.indexOf('data-theme-status') < index.indexOf('id="panel"'), "the live region comes before the panel");
	assert.match(index, /<script src="\.\.\/components\/tooltip\.js"><\/script>/);
	const app = read("gallery/app.js");
	assert.match(app, /import \{ BRAND_NAMES, brandIcon \} from "\.\.\/components\/brand-icons\.js";/);
	assert.match(app, /window\.brandIcon = brandIcon;/);
	assert.match(read("gallery/gallery.css"), /\.gallery-theme-status \{/);
});

test("gallery: the sidebar shell is gated on the container's width in rem, so zoomed text stacks it instead of overflowing", () => {
	const css = read("gallery/gallery.css");
	assert.doesNotMatch(css, /@media \(min-width/, "a px media query ignores text size: 768 px at 200 % text cannot host a 16rem sidebar beside the column");
	assert.match(css, /body \{\s*container-type: inline-size;/, "body is the query container (a container query cannot style the container itself)");
	assert.match(css, /@container \(min-width: 48rem\) \{/, "48rem is 768 px at 100 % text, so nothing moves for the default size");
});

test("gallery: horizontal padding on the column and the stage scales with the shell and caps at the token, so 200 % text on a 320 px phone keeps room for a control", () => {
	const css = read("gallery/gallery.css");
	const main = css.match(/\.gallery-main \{([^}]*)\}/)?.[1];
	const stage = css.match(/\.stage \{([^}]*)\}/)?.[1];
	assert.ok(main && stage, "gallery.css must define .gallery-main and .stage");
	for (const [name, block] of [["main", main], ["stage", stage]]) {
		assert.match(block, /padding-inline: min\(var\(--space-6\), 5cqi\);/, `.gallery-${name === "main" ? "main" : "stage"}: two rem-sized layers at 200 % text left 62 px of a 320 px viewport for content`);
		assert.doesNotMatch(block, /\n\s*padding: /, `${name} must not set shorthand padding over the scaled inline padding`);
	}
});

test("every var() with no fallback names a custom property the design system defines", () => {
	// What extract ships, read from its manifest. The Tailwind bridge is left out: it is not in
	// tokens/index.css, so a plain consumer never gets its --color-* names.
	const { include, exclude } = JSON.parse(read("extract.json"));
	const files = [];
	const walk = (rel) => {
		if (statSync(join(DS, rel)).isDirectory()) {
			for (const name of readdirSync(join(DS, rel))) walk(`${rel}/${name}`);
		} else if (rel.endsWith(".css") && rel !== "tokens/tailwind.css") files.push(rel);
	};
	for (const entry of include.filter((e) => !exclude.includes(e))) walk(entry);
	const code = new Map(files.map((f) => [f, read(f).replace(/\/\*[\s\S]*?\*\//g, "")]));
	const defined = new Set([...code.values()].flatMap((css) => [...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1])));
	const missing = [...code].flatMap(([f, css]) =>
		[...css.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].filter((m) => !defined.has(m[1])).map((m) => `${f}: ${m[1]}`),
	);
	assert.ok(files.length > 40, `walked only ${files.length} CSS files`);
	assert.deepEqual(missing, [], "an undefined token makes the whole declaration invalid, so the browser drops it");
});

test("graphite is registered: imported, in the gallery, and scoped by data-palette", () => {
	const index = read("tokens/palettes/index.css");
	assert.ok(index.includes('@import "./graphite.css";'), "palettes/index.css must import graphite.css");
	const gallery = read("gallery/index.html");
	assert.ok(gallery.includes('data-palette-set="graphite"'), "the gallery must offer a Graphite button");
	const oled = read("tokens/palettes/_oled.css");
	assert.ok(!/\[data-palette="graphite"\]/.test(oled), "_oled.css must not list graphite; graphite.css is its sole source");
	const galleryCss = read("gallery/gallery.css");
	assert.ok(galleryCss.includes('[data-palette="graphite"] .gallery-palettes [data-palette-set="graphite"]'), "gallery.css must highlight the Graphite button when it is active");
});

test("graphite underlines links outside navigation, since its accent has no hue (SC 1.4.1)", () => {
	const g = declaredIn(TOKENS, '[data-palette="graphite"]', "graphite.css");
	assert.equal(g["--link-decoration"], "underline", "graphite must set --link-decoration: underline");
	const base = read("base/base.css");
	const rule = base.indexOf("text-decoration: var(--link-decoration, none)");
	assert.ok(rule > -1, "base.css must read --link-decoration with a none fallback");
	assert.ok(rule < base.indexOf("a:where(:not(.btn)):hover"), "the --link-decoration rule must come before a:hover so the hover underline wins");
	// Specificity (0,0,1): beats reset.css's `a`, and a consumer's own later link rule still wins.
	// Every link outside navigation is covered, classed or not; only link components are skipped.
	assert.ok(base.includes("a:where(:not(nav a, footer a, .site-footer a, .btn, .skip-link, [role])) {"), "the link rule must cover every link outside nav, footer and link components at (0,0,1)");
});

test("graphite is zero-hue: every dark ramp, text, border, accent and secondary channel has R = G = B", () => {
	// The tech inventory asked for a classic gray/black theme with no cast at all,
	// so separation comes from lightness steps, never from hue.
	const g = declaredIn(TOKENS, '[data-palette="graphite"]', "graphite.css");
	for (const token of ["--surface-0", "--surface-1", "--surface-2", "--surface-3", "--surface-4", "--surface-5", "--text", "--text-muted", "--text-faint", "--border", "--border-strong", "--border-soft", "--control-border", "--on-accent"]) {
		const [r, gr, b] = colorOf(g[token]);
		assert.ok(r === gr && gr === b, `graphite ${token} (${g[token]}) must be neutral, got ${r},${gr},${b}`);
	}
	assert.equal(g["--surface-3"], "#131313", "card ground is the approved mockup value");
	const light = declaredIn(TOKENS, '[data-theme="light"][data-palette="graphite"]', "graphite.css");
	for (const [mode, block] of [["dark", g], ["light", light]]) {
		for (const token of ["--accent-rgb", "--accent-strong-rgb", "--secondary-rgb"]) {
			assert.ok(block[token], `graphite ${mode} must set ${token}, or it inherits the warm default`);
			const [r, gr, b] = block[token].split(" ").map(Number);
			assert.ok(r === gr && gr === b, `graphite ${mode} ${token} (${block[token]}) must be neutral`);
		}
	}
});
