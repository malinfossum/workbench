import { expect, test } from "@playwright/test";
import { DATA } from "../fixtures/worst-case-data.js";
import { layoutSuite } from "../playwright.js";

const PAGE = "/libraries/layout-audit/fixtures/worst-case.html";
const pathOf = (name) => `${PAGE}?data=${name}`;

// The full matrix over one page with five data sets: nothing, one item, 40 items,
// long names and missing fields.
layoutSuite({ paths: Object.keys(DATA).map(pathOf), locales: ["nb-NO"] });

// The matrix would pass on a page that never got its data, so check that it did.
for (const [name, { services }] of Object.entries(DATA)) {
	test(`worst-case data "${name}" reaches the page`, async ({ page }) => {
		await page.goto(pathOf(name));
		await expect(page.locator("#services > .card")).toHaveCount(services.length);
		await expect(page.locator("#saved > li")).toHaveCount(services.length);
		await expect(page.locator(".empty-state:visible")).toHaveCount(services.length === 0 ? 2 : 0);
		await expect(page.locator("main")).not.toContainText(/undefined|null/);
	});
}
