/* Playwright adapter: layoutSuite() makes one test per path, locale, width and
   text size, plus the WCAG 1.4.12 spacing cells. A failing test lists every
   violation and attaches a screenshot with each violator outlined in red. */
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { COLOR_SCHEMES, cellName, cells, knownFor, notesFor, pageBackground, TEXT_SPACING_CSS, textSizeCss, unreachableKnown, VIEWPORT_HEIGHT, validateContracts, validateKnown, verdict } from "./shared.js";

export { CONTRACTS, unreachableKnown, validateContracts, validateKnown } from "./shared.js";
export { measureVitals, VITALS_BUDGET } from "./vitals.js";

const AUDIT = fileURLToPath(new URL("./audit.js", import.meta.url));
const IDLE_TIMEOUT = 5000;

// Load a path the way a returning visitor sees it: fonts loaded, then a reload with
// them cached (a font-display: optional face may skip the first paint).
export async function settle(page, path) {
	await page.goto(path);
	await page.evaluate(() => document.fonts.ready);
	const response = await page.reload();
	// Client-side islands render after load. A page that polls never goes idle, so it is read as it stands.
	await page.waitForLoadState("networkidle", { timeout: IDLE_TIMEOUT }).catch((error) => {
		if (error.name !== "TimeoutError") throw error;
	});
	await page.evaluate(() => document.fonts.ready);
	return response?.status() ?? 0;
}

export async function checkLayout(page, cell, { locale, known = [], checkLang = true, contracts = {} } = {}) {
	const off = validateContracts(contracts);
	await page.emulateMedia({ colorScheme: cell.colorScheme ?? "dark", reducedMotion: "reduce" });
	await page.setViewportSize({ width: cell.width, height: VIEWPORT_HEIGHT });
	const status = await settle(page, cell.path);
	if (cell.textSize !== 100) await page.addStyleTag({ content: textSizeCss(cell.textSize) });
	if (cell.spacing) await page.addStyleTag({ content: TEXT_SPACING_CSS });
	await page.addScriptTag({ path: AUDIT });
	const { report, lang } = await page.evaluate(
		async (options) => {
			await document.fonts.ready;
			await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
			return { report: globalThis.auditLayout(document, options), lang: document.documentElement.lang };
		},
		{ known: knownFor(known, cell, locale), off, mark: true },
	);
	const errors = verdict(report, { cell, locale, lang: checkLang ? lang : undefined, status });
	return { report, errors, notes: notesFor(report, contracts) };
}

// Whether prefers-color-scheme changes the page. A class toggle or a stored key ignores it.
export async function themesDiffer(page, path) {
	const seen = [];
	for (const colorScheme of COLOR_SCHEMES) {
		await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
		await settle(page, path);
		seen.push(await page.evaluate(pageBackground));
	}
	return seen[0] !== seen[1];
}

export function layoutSuite({ paths, locales = ["en-US"], known = [], checkLang = true, contracts = {}, colorSchemes = ["dark"] }) {
	validateKnown(known);
	validateContracts(contracts);
	const unreachable = unreachableKnown(known, paths, locales, colorSchemes);
	if (unreachable.length > 0) {
		const scope = (k) => ["paths", "widths", "textSizes", "locales", "colorSchemes", "spacing"].filter((f) => k[f] !== undefined).map((f) => `${f}: ${JSON.stringify(k[f])}`).join(", ");
		throw new Error(unreachable.map((k) => `known entry matches no cell: ${k.contract} ${k.selector} (${scope(k)})`).join("\n"));
	}
	for (const locale of locales) {
		test.describe(`layout, ${locale}`, () => {
			test.use({ locale, reducedMotion: "reduce", bypassCSP: true });
			if (colorSchemes.length > 1) {
				for (const entry of paths) {
					const path = typeof entry === "string" ? entry : entry.path;
					test(`${path} follows prefers-color-scheme`, async ({ page }) => {
						expect(await themesDiffer(page, path), `${path} has the same background in dark and light: the light theme was not reached, so its cells would test dark twice`).toBe(true);
					});
				}
			}
			for (const cell of cells(paths, colorSchemes)) {
				test(cellName(cell), async ({ page }, testInfo) => {
					const { errors, notes } = await checkLayout(page, cell, { locale, known, checkLang, contracts });
					for (const description of notes) testInfo.annotations.push({ type: "layout-audit", description });
					if (errors.length > 0) {
						await testInfo.attach("violations outlined", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
					}
					expect(errors, errors.join("\n")).toEqual([]);
				});
			}
		});
	}
}
