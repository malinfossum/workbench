import { expect, test } from "@playwright/test";
import { DATA } from "../fixtures/worst-case-data.js";
import { layoutSuite } from "../playwright.js";

const PAGE = "/libraries/layout-audit/fixtures/worst-case.html";
const pathOf = (name) => `${PAGE}?data=${name}`;

// The full matrix over one page with five data sets: nothing, one item, 40 items,
// long names and missing fields.
layoutSuite({ paths: Object.keys(DATA).map(pathOf), locales: ["nb-NO"] });

// The matrix would pass on a page that never got its data, so check that it did.
for (const [name, { title, areas, contacts, services }] of Object.entries(DATA)) {
	test(`worst-case data "${name}" reaches the page`, async ({ page }) => {
		await page.goto(pathOf(name));
		await expect(page.locator("#services > .card")).toHaveCount(services.length);
		await expect(page.locator("#saved > li")).toHaveCount(services.length);
		await expect(page.locator(".empty-state:visible")).toHaveCount(services.length === 0 ? 2 : 0);
		await expect(page.locator("#contacts > a")).toHaveText(contacts);
		await expect(page.locator("#area > option")).toHaveText(areas);
		await expect(page.locator("main")).not.toContainText(/undefined|null/);
		// Every value in the data, so a mistyped field name can't drop one in silence.
		await expect(page.locator("h1")).toHaveText(title);
		const cards = await page.locator("#services > .card").allTextContents();
		const rows = await page.locator("#saved > li").allTextContents();
		services.forEach((service, i) => {
			for (const value of Object.values(service).flat().filter(Boolean)) expect(cards[i]).toContain(value);
			for (const value of [service.name, service.phone].filter(Boolean)) expect(rows[i]).toContain(value);
		});
		// A missing value takes its element with it.
		await expect(page.locator("main [data-field]:empty")).toHaveCount(0);
	});
}
