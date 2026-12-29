import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const AUDIT = fileURLToPath(new URL("../audit.js", import.meta.url));
const FIXTURES = "/libraries/layout-audit/fixtures";

async function audit(page, path, width) {
	await page.setViewportSize({ width, height: 800 });
	await page.goto(`${FIXTURES}/${path}`);
	await page.evaluate(() => document.fonts.ready);
	await page.addScriptTag({ path: AUDIT });
	return page.evaluate(() => globalThis.auditLayout(document));
}

// [contract, exact selector of the reported element]
const BROKEN = [
	["control-row", "#bad-row"],
	["switcher", "#bad-switch"],
	["row-list", "#bad-rows"],
	["row-list", "#bad-rows-left"],
	["row-list", "#bad-collapsed"],
	["card-grid", "#bad-slots"],
	["card-grid", "#bad-slot-card"],
	["label", "#bad-label > dt:nth-child(1)"],
	["label", "#bad-label-inner > dt:nth-child(1)"],
	["label", "#bad-label-value > dt:nth-child(1)"],
	["label", "#bad-label-hidden > dt:nth-child(1)"],
	["label", "#bad-label-mixed > dt:nth-child(1)"],
	["label", "#bad-label-orphan"],
	["control-floor", "#bad-floor > button:nth-child(1)"],
	["clipped-text", "#bad-clip > span:nth-child(1)"],
	["data-align", "#bad-typo"],
	["no-sideways-scroll", "#bad-wide"],
];

for (const width of [320, 1280]) {
	test(`bad fixtures: each broken contract is caught at ${width} px`, async ({ page }) => {
		const { violations } = await audit(page, "bad.html", width);
		for (const [contract, selector] of BROKEN) {
			const hit = violations.some((v) => v.contract === contract && v.selector === selector);
			expect(hit, `${contract} at ${selector}\nfound:\n${violations.map((v) => `${v.message} (${v.selector})`).join("\n")}`).toBe(true);
		}
	});

	test(`bad fixtures: a short control inside nested primitives is reported once at ${width} px`, async ({ page }) => {
		const { violations } = await audit(page, "bad.html", width);
		expect(violations.filter((v) => v.selector === "#bad-nested-button")).toHaveLength(1);
	});

	test(`good fixtures: no violations and every primitive counted at ${width} px`, async ({ page }) => {
		const { primitives, violations } = await audit(page, "good.html", width);
		expect(violations.map((v) => `${v.message} (${v.selector})`)).toEqual([]);
		expect(primitives).toBeGreaterThanOrEqual(15);
	});
}

test("a control-row message names the element and the measured numbers", async ({ page }) => {
	const { violations } = await audit(page, "bad.html", 320);
	const row = violations.find((v) => v.selector === "#bad-row");
	expect(row?.message).toMatch(/^control-row: ".+" [\d.]+ px vs [\d.]+ px, bottoms [\d.]+ px apart$/);
});

test("mark: true outlines each violator without moving anything", async ({ page }) => {
	await audit(page, "bad.html", 320);
	const before = await page.evaluate(() => document.querySelector("#bad-row").getBoundingClientRect().toJSON());
	await page.evaluate(() => globalThis.auditLayout(document, { mark: true }));
	const after = await page.evaluate(() => document.querySelector("#bad-row").getBoundingClientRect().toJSON());
	expect(after).toEqual(before);
	await expect(page.locator("#bad-row")).toHaveAttribute("data-layout-violation", "control-row");
	await expect(page.locator("#layout-audit-outline")).toHaveCount(1);
});

test("a collapsed or overflowing container names its size and what the content needs", async ({ page }) => {
	const { violations } = await audit(page, "bad.html", 320);
	const box = violations.find((v) => v.contract === "row-list" && v.selector === "#bad-collapsed");
	expect(box?.message).toMatch(/collapsed/);
	expect(box?.message).toMatch(/^row-list: \d+ items? in a collapsed or overflowing [\d.]+ x [\d.]+ px box/);
});

test("a known entry on a wrapper that contains main is refused", async ({ page }) => {
	await audit(page, "bad.html", 320);
	const error = await page.evaluate(() => {
		const main = document.querySelector("main");
		const wrapper = document.createElement("div");
		wrapper.className = "app-shell";
		main.before(wrapper);
		wrapper.append(main);
		try {
			globalThis.auditLayout(document, { known: [{ contract: "control-row", selector: ".app-shell", reason: "silence everything" }] });
			return null;
		} catch (e) {
			return e.message;
		}
	});
	expect(error).toMatch(/^known entry selector covers the whole page: \.app-shell/);
});

// Which text decides how a label or value looks. [case, dt, dd, looks alike]
// PLAIN is the look of a value, STRONG the look of a label.
const PLAIN = "font-weight: 400; color: rgb(120, 120, 120)";
const STRONG = "font-weight: 700; color: rgb(0, 0, 0)";
const plain = (html) => `style="${PLAIN}">${html}`;
const strong = (html) => `style="${STRONG}">${html}`;
// A value with a closed details whose content box CSS restyles, as accordions do.
const SHOWN = "content-visibility: visible";
const accordion = (css, content) => plain(`<style>.styled::details-content { ${css} }</style><details class="styled"><summary style="${PLAIN}">Mer</summary>${content}</details>`);
const STRONG_CHILD = `<b style="${STRONG}">Long inner text here</b>`;
const STRONG_BARE = `<span style="display: contents; ${STRONG}">Long inner text here</span>`;
const LABEL_CASES = [
	["a styled child of a visually hidden box", plain(`<span class="sr-only"><b style="${STRONG}">Long hidden text here</b></span>Kort`), plain("Value"), true],
	["text at opacity 0", plain(`<span style="opacity: 0; ${STRONG}">Long hidden text here</span>Kort`), plain("Value"), true],
	["text clipped away at full size", plain(`<span style="position: absolute; clip-path: inset(50%); ${STRONG}">Long hidden text here</span>Kort`), plain("Value"), true],
	["hidden text in a display: contents child", plain(`<span style="display: contents; visibility: hidden; ${STRONG}">Long hidden text here</span>Kort`), plain("Value"), true],
	["text in a closed details", plain("Kort"), plain(`<details><summary style="${PLAIN}">Mer</summary><b style="${STRONG}">Long hidden text here</b></details>`), true],
	["text directly in a closed details", plain("Kort"), plain(`<details style="${STRONG}"><summary style="${PLAIN}">Mer</summary>Long hidden text here</details>`), true],
	["bare text that CSS shows from a closed details", strong("Label"), accordion(`${SHOWN}; ${STRONG}`, "Long inner text here"), true],
	["an element that CSS shows from a closed details", strong("Label"), accordion(SHOWN, STRONG_CHILD), true],
	["a closed details shown with display: contents", strong("Label"), accordion("display: contents", STRONG_BARE), true],
	["a closed details shown with display: inline", strong("Label"), accordion("display: inline", STRONG_BARE), true],
	["bare text in a rolled-up accordion", strong("Label"), accordion(`${SHOWN}; block-size: 0; overflow: hidden; ${STRONG}`, "Long inner text here"), false],
	["an element in a rolled-up accordion", strong("Label"), accordion(`${SHOWN}; block-size: 0; overflow: hidden`, STRONG_CHILD), false],
	["bare text in a faded-out accordion", strong("Label"), accordion(`${SHOWN}; opacity: 0; ${STRONG}`, "Long inner text here"), false],
	["an element in a faded-out accordion", strong("Label"), accordion(`${SHOWN}; opacity: 0`, STRONG_CHILD), false],
	["bare text in an accordion with visibility: hidden", strong("Label"), accordion(`${SHOWN}; visibility: hidden; ${STRONG}`, "Long inner text here"), false],
	["bare text in an accordion clipped away", strong("Label"), accordion(`${SHOWN}; clip-path: inset(50%); ${STRONG}`, "Long inner text here"), false],
	["bare text with content-visibility: hidden", plain("Kort"), plain(`<div style="content-visibility: hidden; ${STRONG}">Long hidden text here</div>Value`), true],
	["bare text that is hidden until found", plain("Kort"), plain(`<div hidden="until-found" style="${STRONG}">Long hidden text here</div>Value`), true],
	["text in the padding of a rolled-up accordion", strong("Label"), accordion(`${SHOWN}; block-size: 0; overflow: hidden; padding: 24px; ${STRONG}`, "Long inner text here"), true],
	["text in the padding of a rolled-up border-box accordion", strong("Label"), accordion(`${SHOWN}; box-sizing: border-box; block-size: 0; overflow: hidden; padding: 24px; ${STRONG}`, "Long inner text here"), true],
	["bare text in a table cell with content-visibility: hidden", plain("Kort"), plain(`<div style="display: table-cell; content-visibility: hidden; ${STRONG}">Long hidden text here</div>Value`), true],
	...["inline", "inline list-item", "table", "inline-table", "table-row", "table-row-group", "table-header-group", "table-footer-group", "ruby", "ruby-text"].map((display) => [
		`content-visibility: hidden on display: ${display}, which does nothing`,
		strong("Label"),
		plain(`<span style="display: ${display}; content-visibility: hidden; ${STRONG}">Value</span>`),
		true,
	]),
	["the summary of a closed details", strong("Label"), plain(`<details><summary style="${STRONG}">Mer</summary>Long hidden text here</details>`), true],
	["visible text in a display: contents child", strong(`<span style="display: contents; ${PLAIN}">Label</span>`), plain("Value"), true],
	["opacity 0 on a display: contents child, which does nothing", strong(`<span style="display: contents; opacity: 0; ${PLAIN}">Label</span>`), plain("Value"), true],
	["floated text in a box without height", strong("Label"), plain(`<div><span style="float: left; ${STRONG}">Value</span></div>`), true],
	["text made visible again inside a hidden parent", strong("Label"), plain(`<span style="visibility: hidden"><b style="visibility: visible; ${STRONG}">Value</b></span>`), true],
	["a tie, strong word last", plain("Label"), plain(`Hele <b style="${STRONG}">natt</b>`), true],
	["a tie, strong word first", plain("Label"), plain(`<b style="${STRONG}">Hele</b> natt`), true],
	["text behind a clip rect that shows part of it", `style="${PLAIN}; min-block-size: 1em"><b style="position: absolute; clip: rect(0px, auto, 40px, 0px); ${STRONG}">Label</b>`, plain("Value"), false],
	["text behind an empty clip rect alone, which counts as visible", plain(`<span style="position: absolute; clip: rect(0, 0, 0, 0); ${STRONG}">Long hidden text here</span>Kort`), plain("Value"), false],
	["text at font size 0", plain(`<span style="${STRONG}; font-size: 0">Long hidden text here</span>Kort`), plain("Value"), true],
	["the undrawn fallback text of a meter", plain("Kort"), plain(`<meter value="0.7" style="${STRONG}">70 percent of all</meter> 70 %`), true],
	["the undrawn fallback text of a canvas", plain("Kort"), plain(`<canvas width="20" height="20" style="${STRONG}">A chart of all the years</canvas> 70 %`), true],
	["floated text in an inline box with overflow hidden", strong("Label"), plain(`<span style="overflow: hidden"><span style="float: left; ${STRONG}">Value</span></span>`), true],
	["a display: contents value with one strong word", strong("Label"), `style="display: contents; ${PLAIN}"><b style="${STRONG}">Free</b> for everyone under 18`, false],
	["a closed select, which shows no text node", strong("Label"), plain(`<select><option style="${STRONG}">Value</option></select>`), false],
	["a strong name with a longer hint in the look of the value", strong(`Pris <span style="${PLAIN}">inkludert merverdiavgift</span>`), plain("100 kr"), false],
	["a plain name with a strong hint", plain(`Pris inkludert merverdiavgift <b style="${STRONG}">nå</b>`), plain("100 kr"), false],
	["a label with every part in the look of the value", plain(`<span>Pris</span> <span>nå</span>`), plain("100 kr"), true],
];

test("the label check compares the text people see", async ({ page }) => {
	await audit(page, "good.html", 1280);
	for (const [name, dt, dd, alike] of LABEL_CASES) {
		const found = await page.evaluate((html) => {
			const list = document.createElement("dl");
			list.id = "label-case";
			list.innerHTML = html;
			document.querySelector("main").append(list);
			const { violations } = globalThis.auditLayout(document);
			list.remove();
			return violations.filter((v) => v.contract === "label" && v.selector.startsWith("#label-case")).length;
		}, `<dt ${dt}</dt><dd ${dd}</dd>`);
		expect.soft(found, name).toBe(alike ? 1 : 0);
	}
});

test("a closed details hides its text in a browser without ::details-content", async ({ page }) => {
	await audit(page, "good.html", 1280);
	const found = await page.evaluate((html) => {
		const list = document.createElement("dl");
		list.innerHTML = html;
		document.querySelector("main").append(list);
		const real = globalThis.getComputedStyle;
		globalThis.getComputedStyle = (el, pseudo) => real(el, pseudo ? "::unknown" : undefined);
		const { violations } = globalThis.auditLayout(document);
		globalThis.getComputedStyle = real;
		return violations.filter((v) => v.contract === "label").length;
	}, `<dt ${strong("Label")}</dt><dd ${plain(`<details style="${STRONG}"><summary style="${PLAIN}">Mer</summary>Long hidden text here</details>`)}</dd>`);
	expect(found).toBe(0);
});

// A label must not pass or fail on animation timing.
const FADE_CASES = [
	["a label that stands off", plain(`<b style="${STRONG}">Label</b>`), plain("Value"), 0],
	["a value that looks like its label", strong("Label"), plain(`<b style="${STRONG}">Value</b>`), 1],
];

for (const [name, dt, dd, count] of FADE_CASES) {
	test(`${name} gives the same result before it has faded in`, async ({ page }) => {
		await audit(page, "good.html", 1280);
		for (const faded of ["none", "section", "dl", "dt", "dd"]) {
			const found = await page.evaluate(([html, selector]) => {
				const section = document.createElement("section");
				section.innerHTML = `<dl>${html}</dl>`;
				document.querySelector("main").append(section);
				const target = selector === "section" ? section : section.querySelector(selector);
				if (target) target.style.opacity = "0";
				const { violations } = globalThis.auditLayout(document);
				section.remove();
				return violations.filter((v) => v.contract === "label").length;
			}, [`<dt ${dt}</dt><dd ${dd}</dd>`, faded]);
			expect.soft(found, `opacity 0 on: ${faded}`).toBe(count);
		}
	});
}

test("a label scrolled out of view in an inner pane is still read by its text", async ({ page }) => {
	await audit(page, "good.html", 1280);
	const labels = await page.evaluate((html) => {
		const pane = document.createElement("div");
		pane.style.cssText = "block-size: 200px; overflow: auto";
		pane.innerHTML = `<dl>${html}</dl><div style="block-size: 3000px"></div>`;
		document.querySelector("main").prepend(pane);
		pane.scrollTop = 2000;
		return globalThis.auditLayout(document).violations.filter((v) => v.contract === "label");
	}, `<dt ${plain(`<b style="${STRONG}">Label</b>`)}</dt><dd ${plain("Value")}</dd>`);
	expect(labels).toEqual([]);
});
