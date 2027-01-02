import { expect, test } from "@playwright/test";
import { checkLayout, layoutSuite, themesDiffer } from "../playwright.js";
import { cellName, cells, knownFor, notesFor, unreachableKnown, validateContracts, validateKnown } from "../shared.js";

const GOOD = "/libraries/layout-audit/fixtures/good.html";
const BAD = "/libraries/layout-audit/fixtures/bad.html";
const EMPTY = "/libraries/layout-audit/fixtures/empty.html";
const cell = (path, extra = {}) => ({ path, width: 320, textSize: 100, spacing: false, ...extra });

test("a page with no primitives fails: the audit checked nothing", async ({ page }) => {
	const { errors } = await checkLayout(page, cell(EMPTY), { locale: "en-US" });
	expect(errors.join("\n")).toMatch(/no primitives found/);
});

test("a page that opts out with expectPrimitives: 0 passes", async ({ page }) => {
	const { errors } = await checkLayout(page, cell(EMPTY, { expectPrimitives: 0 }), { locale: "en-US" });
	expect(errors).toEqual([]);
});

test("an error page fails on its status", async ({ page }) => {
	const { errors } = await checkLayout(page, cell("/libraries/layout-audit/fixtures/missing.html"), { locale: "en-US" });
	expect(errors.join("\n")).toMatch(/answered HTTP 404/);
});

test("a locale cell that renders another language fails", async ({ page }) => {
	const { errors } = await checkLayout(page, cell(GOOD), { locale: "nb-NO" });
	expect(errors.join("\n")).toMatch(/rendered <html lang="en">/);
});

test("a known entry covers its violation and nothing else", async ({ page }) => {
	const known = [{ contract: "control-row", selector: "#bad-row", reason: "fixture" }];
	const { errors } = await checkLayout(page, cell(BAD), { locale: "en-US", known });
	expect(errors.some((e) => e.endsWith("(#bad-row)"))).toBe(false);
	expect(errors.join("\n")).toMatch(/^switcher: /m);
});

test("a known entry that no longer reproduces fails, so the list only shrinks", async ({ page }) => {
	const known = [{ contract: "control-row", selector: "#row-good", reason: "fixed long ago" }];
	const { errors } = await checkLayout(page, cell(GOOD), { locale: "en-US", known });
	expect(errors.join("\n")).toMatch(/no longer reproduces, remove it: control-row #row-good \(fixed long ago\)/);
});

test("a known entry with an invalid selector fails loudly", async ({ page }) => {
	const known = [{ contract: "control-row", selector: "#row-good[", reason: "typo" }];
	await expect(checkLayout(page, cell(BAD), { locale: "en-US", known })).rejects.toThrow(/invalid selector/);
});

test("a known entry that covers the whole page is refused", async ({ page }) => {
	const known = [{ contract: "control-row", selector: "main", reason: "silence everything" }];
	await expect(checkLayout(page, cell(BAD), { locale: "en-US", known })).rejects.toThrow(/covers the whole page/);
});

test("known entries apply only to the cells they name", () => {
	const known = [{ contract: "control-row", selector: "#x", reason: "narrow only", widths: [320] }];
	expect(knownFor(known, cell(GOOD), "en-US")).toHaveLength(1);
	expect(knownFor(known, cell(GOOD, { width: 1280 }), "en-US")).toHaveLength(0);
});

test("a known entry without a reason is refused", () => {
	expect(() => validateKnown([{ contract: "control-row", selector: "#x" }])).toThrow(/reason/);
});

test("the matrix has six widths at two text sizes plus two spacing cells per path", () => {
	const all = cells(["/a", { path: "/b", expectPrimitives: 0 }]);
	expect(all).toHaveLength(28);
	expect(all.filter((c) => c.spacing).map((c) => c.width)).toEqual([320, 1280, 320, 1280]);
	expect(all.filter((c) => c.path === "/b").every((c) => c.expectPrimitives === 0)).toBe(true);
});

test("a known entry that no matrix cell can reach makes the suite throw", () => {
	const known = [{ contract: "control-row", selector: "#x", reason: "typo in scope", widths: [999] }];
	expect(() => layoutSuite({ paths: [GOOD], known })).toThrow(/known entry matches no cell: control-row #x \(widths: \[999\]\)/);
});

test("a known entry with an unknown contract name is refused", () => {
	expect(() => validateKnown([{ contract: "control-rows", selector: "#x", reason: "typo" }])).toThrow(/unknown contract "control-rows".*#x/);
});

test("content that renders after load is audited too", async ({ page }) => {
	const late = `data:text/html,${encodeURIComponent('<!doctype html><html lang="en"><body><main></main><script>addEventListener("load", () => setTimeout(() => { document.querySelector("main").innerHTML = \'<div class="switcher"><button>One</button></div>\' }, 300))</script></body></html>')}`;
	const { errors } = await checkLayout(page, cell(late), { locale: "en-US" });
	expect(errors.join("\n")).toMatch(/^control-floor: /m);
});

const BLENDED = `data:text/html,${encodeURIComponent('<!doctype html><html lang="en"><body style="background:#000;color:#fff"><main><div class="card"><h3>Title</h3><p>Body</p></div><div class="card" style="margin-top:40px"><h3>Title</h3><p>Body</p></div></main></body></html>')}`;
const themed = (css) => `data:text/html,${encodeURIComponent(`<!doctype html><html lang="en"><head><style>body { background: #000 } ${css}</style></head><body><main>Text</main></body></html>`)}`;

test("without new options the matrix keeps its size and runs in dark", () => {
	const all = cells(["/a"]);
	expect(all).toHaveLength(14);
	expect(all.every((c) => c.colorScheme === "dark")).toBe(true);
});

test("two color schemes double the matrix and show in the cell name", () => {
	const all = cells(["/a"], ["dark", "light"]);
	expect(all).toHaveLength(28);
	expect(cellName(all.at(-1))).toBe("/a at 1280 px, light, text 100 %, WCAG 1.4.12 spacing");
});

test("a known entry scoped to light needs a light cell", () => {
	const known = [{ contract: "tone-step", selector: "#x", reason: "fixture", colorSchemes: ["light"] }];
	expect(unreachableKnown(known, ["/a"], ["en-US"])).toHaveLength(1);
	expect(unreachableKnown(known, ["/a"], ["en-US"], ["dark", "light"])).toHaveLength(0);
});

test("switching a contract off needs a known name and a reason", () => {
	expect(validateContracts({ "accent-load": { enabled: false, reason: "brand page" } })).toEqual(["accent-load"]);
	expect(() => validateContracts({ "accent-load": { enabled: false } })).toThrow(/reason/);
	expect(() => validateContracts({ "accent-load": false })).toThrow(/reason/);
	expect(() => validateContracts({ accent: { enabled: false, reason: "typo" } })).toThrow(/unknown contract "accent"/);
});

test("a switched-off contract passes and its reason is in the notes", async ({ page }) => {
	const on = await checkLayout(page, cell(BLENDED), { locale: "en-US" });
	expect(on.errors.join("\n")).toMatch(/^tone-step: /m);
	const contracts = { "tone-step": { enabled: false, reason: "until the next redesign" } };
	const { errors, notes } = await checkLayout(page, cell(BLENDED), { locale: "en-US", contracts });
	expect(errors).toEqual([]);
	expect(notes).toEqual(["tone-step is switched off: until the next redesign"]);
});

test("a known entry for a switched-off contract is reported as stale", async ({ page }) => {
	const contracts = { "tone-step": { enabled: false, reason: "off" } };
	const known = [{ contract: "tone-step", selector: ".card", reason: "old" }];
	const { errors } = await checkLayout(page, cell(BLENDED), { locale: "en-US", contracts, known });
	expect(errors.join("\n")).toMatch(/no longer reproduces, remove it: tone-step .card/);
});

test("unmeasured text is a note, not an error", () => {
	expect(notesFor({ unmeasured: 3 }, {})).toEqual(["3 text runs sit on an image or gradient and were not measured"]);
	expect(notesFor({ unmeasured: 1 }, {})).toEqual(["1 text run sits on an image or gradient and was not measured"]);
});

test("a theme that follows the system is told apart from one that needs a class", async ({ page }) => {
	expect(await themesDiffer(page, themed("@media (prefers-color-scheme: light) { body { background: #fff } }"))).toBe(true);
	expect(await themesDiffer(page, themed("body.light { background: #fff }"))).toBe(false);
});
