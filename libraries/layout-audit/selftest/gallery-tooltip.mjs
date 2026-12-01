/* Manual browser check for the tooltip's anchor positioning (design system 3.13.0).
   Not a spec file, so `playwright test` ignores it; no CI job audits the gallery.
   In Chromium, which runs the @supports block: every footer tip sits centered on
   its control with an 8 px gap and inside the viewport at every matrix width
   and 1600 px;
   hosts pinned to the four screen corners flip to the side with room and stay
   inside; a pressed .btn host keeps its tip off the control; a host inside an
   overflow: hidden box shows its tip outside the box; a host in a tall .row-list
   (container-type) still flips against the viewport; a focused host scrolled out
   of an overflow: auto panel hides its tip. Needs the self-test server:
   `node selftest/serve.mjs` from libraries/layout-audit, then
   `node selftest/gallery-tooltip.mjs`. */
import { chromium } from "@playwright/test";
import { VIEWPORT_HEIGHT, WIDTHS } from "../shared.js";

const ORIGIN = "http://127.0.0.1:4400";
const GALLERY = "/libraries/design-system/gallery/index.html";
const PAGE_WIDTH_CSS = ".gallery { display: block; } .gallery-sidebar { display: none; } .gallery-main { max-width: none; }";
const GAP = 8;
// The shared matrix plus 1600 px, the wide step it does not cover.
const TIP_WIDTHS = [...new Set([...WIDTHS, 1600])].sort((a, b) => a - b);

const browser = await chromium.launch();
const page = await (await browser.newContext({ locale: "en-US", reducedMotion: "reduce" })).newPage();
let failures = 0;

function report(ok, line) {
	if (!ok) failures += 1;
	console.log(`${ok ? "ok  " : "FAIL"} ${line}`);
}

// Where the shown bubble sits relative to its host, in viewport pixels.
function placement(host) {
	return host.evaluate((el) => {
		const b = el.querySelector(".tip-bubble").getBoundingClientRect();
		const h = el.getBoundingClientRect();
		const side = b.top >= h.bottom - 0.5 ? "below" : b.bottom <= h.top + 0.5 ? "above" : "overlap";
		return {
			shown: getComputedStyle(el.querySelector(".tip")).display !== "none",
			side,
			gap: side === "below" ? b.top - h.bottom : h.top - b.bottom,
			offCenter: Math.abs((b.left + b.right) / 2 - (h.left + h.right) / 2),
			inside: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight,
			bubbleBottom: b.bottom,
		};
	});
}

async function openGallery(width) {
	await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
	await page.goto(ORIGIN + GALLERY);
	await page.evaluate(() => document.fonts.ready);
}

await openGallery(1280);
const anchored = await page.evaluate(() => ["anchor-scope: all", "position-area: block-end", "position-visibility: anchors-visible"].every((d) => CSS.supports(d)));
report(anchored, "this browser runs the anchor-positioning block");

for (const width of TIP_WIDTHS) {
	await openGallery(width);
	await page.click('[data-action="nav"][data-id="footer"]');
	await page.waitForSelector(".site-footer");
	await page.addStyleTag({ content: PAGE_WIDTH_CSS });
	const hosts = page.locator(".site-footer-bar .tip-host");
	for (let i = 0; i < (await hosts.count()); i++) {
		const host = hosts.nth(i);
		await host.scrollIntoViewIfNeeded();
		await host.hover();
		const p = await placement(host);
		const ok = p.shown && p.side === "above" && Math.abs(p.gap - GAP) < 0.5 && p.offCenter < 1 && p.inside;
		report(ok, `${width} px: footer tip ${i + 1} above, ${GAP} px gap, centered, inside (gap ${p.gap.toFixed(1)}, off center ${p.offCenter.toFixed(1)})`);
	}
}

// Probes the gallery does not have: corner hosts, a .btn host, a host in a clipping box.
await openGallery(320);
await page.addStyleTag({ content: ".gallery { display: none; }" });
await page.evaluate(() => {
	const tip = (text, above) => `<span class="tip${above ? " tip-above" : ""}" aria-hidden="true"><span class="tip-bubble">${text}</span></span>`;
	const corners = { tl: "top: 0; left: 0", tr: "top: 0; right: 0", bl: "bottom: 0; left: 0", br: "bottom: 0; right: 0" };
	for (const [id, inset] of Object.entries(corners)) {
		document.body.insertAdjacentHTML(
			"beforeend",
			`<button class="tip-host" id="${id}" style="position: fixed; ${inset}; inline-size: 44px; block-size: 44px">x${tip("A deliberately long tooltip label", false)}</button>`,
		);
	}
	document.body.insertAdjacentHTML(
		"beforeend",
		`<button class="btn tip-host" id="btn" style="position: fixed; top: 200px; left: 120px">B${tip("Pressed", false)}</button>
		 <div id="clip" style="position: fixed; top: 300px; left: 120px; inline-size: 60px; block-size: 60px; overflow: hidden"><button class="tip-host" id="clipped" style="inline-size: 44px; block-size: 44px">C${tip("Clipped", false)}</button></div>`,
	);
});

for (const id of ["tl", "tr", "bl", "br"]) {
	for (const preferred of ["above", "below"]) {
		const host = page.locator(`#${id}`);
		await host.evaluate((el, above) => el.querySelector(".tip").classList.toggle("tip-above", above), preferred === "above");
		await host.hover();
		const p = await placement(host);
		const expected = id.startsWith("t") ? "below" : "above";
		report(p.shown && p.side === expected && p.inside, `320 px: ${id} corner host preferring ${preferred} shows ${expected} and inside (got ${p.side}, inside ${p.inside})`);
	}
}

const btn = page.locator("#btn");
await btn.hover();
await page.mouse.down();
const pressed = await placement(btn);
await page.mouse.up();
report(pressed.side === "below" && Math.abs(pressed.gap - GAP) < 0.5, `a pressed .btn host keeps its tip below with an ${GAP} px gap (got ${pressed.side}, gap ${pressed.gap.toFixed(1)})`);

const clipped = page.locator("#clipped");
await clipped.hover();
const escaped = await page.evaluate(() => {
	const b = document.querySelector("#clipped .tip-bubble").getBoundingClientRect();
	const box = document.getElementById("clip").getBoundingClientRect();
	const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
	return b.bottom > box.bottom && Boolean(hit?.closest(".tip-bubble"));
});
report(escaped, "a host inside an overflow: hidden box shows its tip outside the box");

// container-type (on .row-list and the gallery body) must not become the tip's frame:
// a host near the viewport bottom inside a much taller .row-list still flips above.
// The list is fixed, so hovering never scrolls the page; a fixed box is no frame.
await openGallery(320);
await page.addStyleTag({ content: ".gallery { display: none; }" });
await page.evaluate((height) => {
	document.body.insertAdjacentHTML(
		"beforeend",
		`<div class="row-list" style="position: fixed; top: 0; left: 120px; inline-size: 160px">
			<div><div style="block-size: ${height - 60}px"></div><button class="tip-host" id="in-list" style="inline-size: 44px; block-size: 44px">L<span class="tip" aria-hidden="true"><span class="tip-bubble">In a row-list</span></span></button></div>
			<div style="block-size: ${height * 3}px"></div>
		</div>`,
	);
}, VIEWPORT_HEIGHT);
const inList = page.locator("#in-list");
await inList.hover();
const listed = await placement(inList);
report(listed.shown && listed.side === "above" && listed.inside, `a host in a tall .row-list flips against the viewport, not the list (got ${listed.side}, inside ${listed.inside})`);

// A tip whose host scrolls out of an overflow: auto panel hides instead of floating over the page.
await openGallery(1280);
await page.addStyleTag({ content: ".gallery { display: none; }" });
await page.evaluate(() => {
	document.body.insertAdjacentHTML(
		"beforeend",
		`<div id="tip-panel" style="position: fixed; top: 300px; left: 300px; inline-size: 300px; block-size: 120px; overflow: auto">
			<button class="tip-host" id="in-panel" style="margin-block-start: 60px; inline-size: 44px; block-size: 44px">P<span class="tip" aria-hidden="true"><span class="tip-bubble">In a panel</span></span></button>
			<div style="block-size: 600px"></div>
		</div>`,
	);
});
await page.keyboard.press("Shift");
await page.locator("#in-panel").focus();
const shownBefore = await page.locator("#in-panel .tip").evaluate((el) => getComputedStyle(el).display !== "none");
await page.evaluate(() => {
	document.getElementById("tip-panel").scrollTop = 200;
});
await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const floating = await page.evaluate(() => {
	const b = document.querySelector("#in-panel .tip-bubble").getBoundingClientRect();
	const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
	return Boolean(hit?.closest(".tip-bubble"));
});
report(shownBefore && !floating, `a focused host scrolled out of its panel hides its tip (shown before ${shownBefore}, floating after ${floating})`);

await browser.close();
console.log(failures === 0 ? "All checks passed." : `${failures} check(s) failed.`);
process.exitCode = failures === 0 ? 0 : 1;
