/* Puppeteer adapter for scaffolds that run node:test with Puppeteer (web-vite).
   Same steps as the Playwright adapter: settle, apply the cell, inject, audit, judge. */
import { readFileSync } from "node:fs";
import { COLOR_SCHEMES, knownFor, notesFor, pageBackground, TEXT_SPACING_CSS, textSizeCss, VIEWPORT_HEIGHT, validateContracts, verdict } from "./shared.js";

export { CONTRACTS, cellName, cells, knownFor, unreachableKnown, validateContracts, validateKnown } from "./shared.js";
export { measureVitals, VITALS_BUDGET } from "./vitals.js";

const AUDIT = readFileSync(new URL("./audit.js", import.meta.url), "utf8");

const emulate = (page, colorScheme) =>
	page.emulateMediaFeatures([
		{ name: "prefers-reduced-motion", value: "reduce" },
		{ name: "prefers-color-scheme", value: colorScheme },
	]);

async function settle(page, url) {
	await page.goto(url, { waitUntil: "networkidle0" });
	await page.evaluate(() => document.fonts.ready);
	return page.reload({ waitUntil: "networkidle0" });
}

export async function checkLayout(page, url, cell, { locale, known = [], checkLang = true, contracts = {} } = {}) {
	const off = validateContracts(contracts);
	await page.setBypassCSP(true);
	await emulate(page, cell.colorScheme ?? "dark");
	await page.setViewport({ width: cell.width, height: VIEWPORT_HEIGHT });
	const response = await settle(page, url);
	if (cell.textSize !== 100) await page.addStyleTag({ content: textSizeCss(cell.textSize) });
	if (cell.spacing) await page.addStyleTag({ content: TEXT_SPACING_CSS });
	await page.addScriptTag({ content: AUDIT });
	const { report, lang } = await page.evaluate(
		async (options) => {
			await document.fonts.ready;
			await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
			return { report: globalThis.auditLayout(document, options), lang: document.documentElement.lang };
		},
		{ known: knownFor(known, cell, locale), off, mark: true },
	);
	const errors = verdict(report, { cell, locale, lang: checkLang ? lang : undefined, status: response?.status() ?? 0 });
	return { report, errors, notes: notesFor(report, contracts) };
}

// Whether prefers-color-scheme changes the page. A class toggle or a stored key ignores it.
export async function themesDiffer(page, url) {
	const seen = [];
	for (const colorScheme of COLOR_SCHEMES) {
		await emulate(page, colorScheme);
		await settle(page, url);
		seen.push(await page.evaluate(pageBackground));
	}
	return seen[0] !== seen[1];
}
