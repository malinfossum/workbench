/* Measures the separation limits on a build before and after a fix I have judged.
   Usage: node selftest/calibrate.mjs <before-url> <after-url> <path> [path...]
   In Git Bash, set MSYS_NO_PATHCONV=1 first, or it rewrites the paths.
   Prints, per cell and limit, the worst value in each build. A limit works when it
   lies between the two columns. Not shipped. */
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { settle } from "../playwright.js";
import { textSizeCss, VIEWPORT_HEIGHT } from "../shared.js";

const AUDIT = fileURLToPath(new URL("../audit.js", import.meta.url));
const NEW = ["tone-step", "item-gap", "heading-step", "accent-load"];
// The cells run.mjs will use (spec, Part 2), in dark: Rookdex has no light theme.
const CELLS = [[320, 100], [1280, 100], [1920, 100], [320, 200]];
const HIGH_IS_BAD = new Set(["accentShare", "chroma"]);

const [before, after, ...paths] = process.argv.slice(2);
if (paths.length === 0) {
	console.error("usage: node selftest/calibrate.mjs <before-url> <after-url> <path> [path...]");
	process.exit(2);
}

const browser = await chromium.launch();
async function measure(origin, path, [width, textSize]) {
	const context = await browser.newContext({ colorScheme: "dark", reducedMotion: "reduce", bypassCSP: true, viewport: { width, height: VIEWPORT_HEIGHT } });
	const page = await context.newPage();
	const status = await settle(page, new URL(path, origin).href);
	if (status !== 200) throw new Error(`${origin}${path} answered ${status}`);
	if (textSize !== 100) await page.addStyleTag({ content: textSizeCss(textSize) });
	await page.addScriptTag({ path: AUDIT });
	const report = await page.evaluate(() => globalThis.auditLayout(document, { measure: true }));
	await context.close();
	return report;
}
const worst = (report, limit) => {
	const values = report.measures.filter((m) => m.limit === limit).map((m) => m.value);
	if (values.length === 0) return "none";
	return (HIGH_IS_BAD.has(limit) ? Math.max(...values) : Math.min(...values)).toFixed(3);
};
const count = (report, contract) => report.violations.filter((v) => v.contract === contract).length;

for (const path of paths) {
	// The cells of one path load side by side; printing stays in order.
	const reports = await Promise.all(CELLS.map((cell) => Promise.all([measure(before, path, cell), measure(after, path, cell)])));
	for (const [i, cell] of CELLS.entries()) {
		const [a, b] = reports[i];
		console.log(`\n${path} at ${cell[0]} px, text ${cell[1]} %`);
		for (const limit of ["inkStep", "gap", "headingRatio", "chroma", "accentShare"]) console.log(`  ${limit.padEnd(13)} before ${worst(a, limit).padStart(7)}   after ${worst(b, limit).padStart(7)}`);
		for (const contract of NEW) console.log(`  ${contract.padEnd(13)} before ${String(count(a, contract)).padStart(4)} findings   after ${count(b, contract)}`);
		for (const v of b.violations.filter((v) => NEW.includes(v.contract)).slice(0, 5)) console.log(`    after: ${v.message} (${v.selector})`);
	}
}
await browser.close();
