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
const LABEL_CASES = [
	["a styled child of a visually hidden box", plain(`<span class="sr-only"><b style="${STRONG}">Long hidden text here</b></span>Kort`), plain("Value"), true],
	["text at opacity 0", plain(`<span style="opacity: 0; ${STRONG}">Long hidden text here</span>Kort`), plain("Value"), true],
	["text clipped away at full size", plain(`<span style="position: absolute; clip-path: inset(50%); ${STRONG}">Long hidden text here</span>Kort`), plain("Value"), true],
	["hidden text in a display: contents child", plain(`<span style="display: contents; visibility: hidden; ${STRONG}">Long hidden text here</span>Kort`), plain("Value"), true],
	["text in a closed details", plain("Kort"), plain(`<details><summary style="${PLAIN}">Mer</summary><b style="${STRONG}">Long hidden text here</b></details>`), true],
	["visible text in a display: contents child", strong(`<span style="display: contents; ${PLAIN}">Label</span>`), plain("Value"), true],
	["floated text in a box without height", strong("Label"), plain(`<div><span style="float: left; ${STRONG}">Value</span></div>`), true],
	["text made visible again inside a hidden parent", strong("Label"), plain(`<span style="visibility: hidden"><b style="visibility: visible; ${STRONG}">Value</b></span>`), true],
	["a tie, strong word last", plain("Label"), plain(`Hele <b style="${STRONG}">natt</b>`), true],
	["a tie, strong word first", plain("Label"), plain(`<b style="${STRONG}">Hele</b> natt`), true],
	["text moved off screen", plain(`<span style="position: absolute; left: -9999px; ${STRONG}">Long hidden text here</span>Kort`), plain("Value"), true],
	["text behind an empty clip rect", plain(`<span style="position: absolute; clip: rect(0, 0, 0, 0); ${STRONG}">Long hidden text here</span>Kort`), plain("Value"), true],
	["text at font size 0", plain(`<span style="${STRONG}; font-size: 0">Long hidden text here</span>Kort`), plain("Value"), true],
	["the undrawn fallback text of a meter", plain("Kort"), plain(`<meter value="0.7" style="${STRONG}">70 percent of all</meter> 70 %`), true],
	["the undrawn fallback text of a canvas", plain("Kort"), plain(`<canvas width="20" height="20" style="${STRONG}">A chart of all the years</canvas> 70 %`), true],
	["floated text in an inline box with overflow hidden", strong("Label"), plain(`<span style="overflow: hidden"><span style="float: left; ${STRONG}">Value</span></span>`), true],
	["a display: contents value with one strong word", strong("Label"), `style="display: contents; ${PLAIN}"><b style="${STRONG}">Free</b> for everyone under 18`, false],
	["a closed select, which shows no text node", strong("Label"), plain(`<select><option style="${STRONG}">Value</option></select>`), false],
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

test("a section that has not faded in yet gives the same label result", async ({ page }) => {
	await audit(page, "good.html", 1280);
	const labels = await page.evaluate((html) => {
		document.querySelector("main").insertAdjacentHTML("beforeend", `<section style="opacity: 0"><dl>${html}</dl></section>`);
		return globalThis.auditLayout(document).violations.filter((v) => v.contract === "label");
	}, `<dt ${plain(`<b style="${STRONG}">Label</b>`)}</dt><dd ${plain("Value")}</dd>`);
	expect(labels).toEqual([]);
});
