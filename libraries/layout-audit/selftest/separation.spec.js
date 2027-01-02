import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const AUDIT = fileURLToPath(new URL("../audit.js", import.meta.url));
const SEPARATION = ["tone-step", "item-gap", "heading-step", "accent-load"];

// The design system's ink in both themes, written out so the cases stand on their own.
const THEMES = {
	dark: "--page:#000; --card:#11161b; --text:#f4f7fa; --muted:#b4bdc7; --line:#3a444e; --accent:#f0b429; --danger:#ff8a80",
	light: "--page:#f7f8f9; --card:#fff; --text:#12161b; --muted:#4e565f; --line:#b9c0c7; --accent:#8a5a00; --danger:#b3261e",
};
const page = (theme, body) => `<!doctype html><html lang="en"><head><style>
	:root { ${THEMES[theme]} }
	* { box-sizing: border-box; margin: 0 }
	body { background: var(--page); color: var(--muted); font: 400 16px/1.5 sans-serif; padding: 24px }
	h2 { font-size: 24px; color: var(--text); margin: 40px 0 8px } h3 { font-size: 20px; color: var(--text); margin-bottom: 4px }
	.grid { display: grid; gap: 16px } .card { background: var(--card); padding: 16px }
	.pill { display: inline-block; padding: 2px 8px; border-radius: 99px; background: var(--line); font-size: 12px; color: var(--text) }
	button { font: 500 14px sans-serif; color: var(--text); background: var(--line); min-height: 44px; border: 0 }
	a { color: inherit } p a, li a { color: var(--accent) } .full { color: var(--text) } dt, strong { color: var(--text); font-weight: 600 }
	ul { list-style: none; padding: 0 }
</style></head><body><main>${body}</main></body></html>`;
const grid = (card) => `<div class="grid">${card}${card}</div>`;
const CARD = '<div class="card"><h3>Title</h3><p>Body text</p></div>';
// Rows with a checkbox, where the label is the row's name.
const ticks = (name, text) => `<ul class="grid">${[1, 2].map((n) => `<li class="card"><input type="checkbox" id="tick-${n}"><div><label for="tick-${n}" style="font-size:17px;font-weight:700;color:var(--${name})">Name</label><div style="font-size:12px">Meta</div></div><p style="color:var(--${text})">Description</p></li>`).join("")}</ul>`;

// [what it shows, markup, the contracts that must fail]
const CASES = [
	["a card with a full-ink title and muted body", grid(CARD), []],
	["a card whose body shares the title's ink", grid('<div class="card"><h3>Title</h3><p class="full">Body</p></div>'), ["tone-step"]],
	["a muted title over full-ink body", grid('<div class="card"><h3 style="color:var(--muted)">Title</h3><p class="full">Body</p></div>'), ["tone-step", "heading-step"]],
	["a title that differs in color only", grid('<div class="card"><div class="full">Title</div><div>Body</div></div>'), ["tone-step"]],
	["a card with a dl, a button and a bold word", grid('<div class="card"><h3>Title</h3><dl><dt>Open</dt><dd>All day</dd></dl><p>Body <strong>now</strong></p><button>Call</button></div>'), []],
	["the same card with a second full-ink line", grid('<div class="card"><h3>Title</h3><dl><dt>Open</dt><dd>All day</dd></dl><p>Body <strong>now</strong></p><p class="full">More</p><button>Call</button></div>'), ["tone-step"]],
	["a pill in full ink beside the title", grid('<div class="card"><h3>Title</h3><span class="pill">New</span><p>Body</p></div>'), []],
	["body text under 4.5:1", grid('<div class="card"><h3>Title</h3><p style="color:#777">Body</p></div>'), ["tone-step"]],
	["a card built as a button", grid('<button class="card" style="display:block"><span class="full" style="display:block;font-size:20px">Title</span><span class="full" style="display:block">Body</span></button>'), ["tone-step"]],
	["a state class does not split the group", `<div class="grid">${CARD}<div class="card active"><h3>Title</h3><p class="full">Body</p></div></div>`, ["tone-step"]],
	["color-mix() ink", grid('<div class="card"><h3>Title</h3><p style="color:color-mix(in oklab, var(--text) 98%, var(--muted))">Body</p></div>'), ["tone-step"]],
	["a data table", "<table><tr><th>Name</th><th>Age</th></tr><tr><td>Kari</td><td>40</td></tr><tr><td>Ola</td><td>41</td></tr></table>", []],
	["prose with inline code", '<div class="prose"><p class="full">One <code>x</code></p><p class="full">Two</p></div>', []],
	["a card that holds a list of rows", grid(`<div class="card"><h3>Title</h3><ul>${'<li style="padding:8px 0;border-top:1px solid var(--line)"><div class="full" style="font-weight:600">Row</div><div>Meta</div></li>'.repeat(2)}</ul></div>`), []],
	["bare rows 4 px apart", `<ul style="display:grid;gap:4px">${'<li><div class="full" style="font-weight:600">Row</div><div>Meta</div></li>'.repeat(3)}</ul>`, ["item-gap"]],
	["bare rows with air in their padding", `<ul>${'<li style="padding:8px 0"><div class="full" style="font-weight:600">Row</div><div>Meta</div></li>'.repeat(3)}</ul>`, []],
	["rows 4 px apart with a hairline", `<ul>${'<li style="padding:2px 0;border-bottom:1px solid var(--line)"><div class="full" style="font-weight:600">Row</div><div>Meta</div></li>'.repeat(3)}</ul>`, []],
	["a hairline in the color of the page", `<ul>${'<li style="padding:2px 0;border-bottom:1px solid var(--page)"><div class="full" style="font-weight:600">Row</div><div>Meta</div></li>'.repeat(3)}</ul>`, ["item-gap"]],
	["cards that touch and share one surface", `<div>${'<div class="card" style="padding:4px"><h3 style="margin:0">Title</h3><p>Body</p></div>'.repeat(2)}</div>`, ["item-gap"]],
	["a heading closer to the text above it", '<p>Before</p><div><h2 style="margin:4px 0 24px">Heading</h2></div><p>After</p>', ["heading-step"]],
	["a heading with an inline count", "<p>Before</p><h2>Heading <span>3</span></h2><p>After</p>", []],
	["a heading row with a See all link", '<p>Before</p><div style="display:flex;justify-content:space-between;align-items:baseline"><h2>Heading</h2><a href="#x">See all</a></div><p>After</p>', []],
	["a heading the size of its text", '<p>Before</p><h2 style="font-size:16px;font-weight:400">Heading</h2><p>After</p>', ["heading-step"]],
	["an eyebrow above the title", '<p>Before</p><div style="margin-top:40px"><p style="font-size:12px">Eyebrow</p><h2 style="margin:0 0 8px">Heading</h2><p>After</p></div>', []],
	["a heading over a card with deep padding", '<p>Before</p><h2 style="margin:24px 0 12px">Heading</h2><div class="card" style="padding:32px"><p>After</p></div>', []],
	["a heading placed by a card grid", `<p>Before</p><div class="grid card-grid">${'<div class="card"><h3 style="margin-bottom:60px">Title</h3><p>Body</p></div>'.repeat(2)}</div>`, []],
	["unrelated blocks that share a utility class", '<div class="flex"><h2>One</h2><p>Body</p></div><div class="flex"><h2>Two</h2><p>Body</p></div>', []],
	["an accent tagline", '<p style="color:var(--accent)">A tagline in the accent color, long enough to count</p>', ["accent-load"]],
	["an accent link in a list item", '<ul><li>Read <a href="#x">the whole guide to the east coast</a> first</li></ul>', []],
	["an error message with an icon", '<p style="color:var(--danger)"><svg width="16" height="16"></svg> The address could not be saved, try again</p>', []],
	["a skip link parked above the page", '<a href="#x" style="position:absolute;top:-800px;width:900px;height:400px;color:var(--accent)">Skip straight to the main content of this page</a><a href="#x" style="position:absolute;top:-800px;width:900px;height:400px;background:var(--accent)">Skip</a><p>Text</p>', []],
	["two rows of page links", '<nav class="chips"><a class="full" href="#x">Treasures</a> <a class="full" href="#x">Cards</a></nav><nav class="chips"><a class="full" href="#x">Weapons</a> <a class="full" href="#x">Cars</a></nav>', []],
	["a full-ink action link in a card's foot", grid('<div class="card"><h3>Title</h3><p>Body</p><div><a class="full" href="#x">Tick it off</a></div></div>'), []],
	["a full-ink action link straight in a list item", `<ul class="grid">${'<li class="card"><h3>Title</h3><div>Body</div><a class="full" href="#x">Tick it off</a></li>'.repeat(2)}</ul>`, []],
	["a card that is one link around title and body", grid('<div class="card"><a href="#x"><h3>Title</h3><div class="full">Body</div></a></div>'), ["tone-step"]],
	["a full-ink link that is a card's whole paragraph", grid('<div class="card"><h3>Title</h3><p><a class="full" href="#x">Read the guide</a></p></div>'), ["tone-step"]],
	["list items that only hold a bordered chip", `<ul style="display:flex;gap:8px">${'<li><a href="#x" style="display:block;width:300px;border:1px solid var(--line);padding:8px;color:inherit"><div class="full" style="font-weight:600">Row</div><div>Meta</div></a></li>'.repeat(3)}</ul>`, []],
	["list items whose chip has a border no one can see", `<ul style="display:flex;gap:8px">${'<li><a href="#x" style="display:block;width:300px;border:1px solid var(--page);color:inherit"><div class="full" style="font-weight:600">Row</div><div>Meta</div></a></li>'.repeat(3)}</ul>`, ["item-gap"]],
	["a set heading above card titles of its own size", `<p>Before</p><h2 style="font-size:16px;font-weight:700">Set</h2>${grid('<div class="card"><h3 style="font-size:17px;font-weight:700">Title</h3><p style="font-size:14px">Body</p></div>')}`, []],
	["a set heading no stronger than the text under the card title", `<p>Before</p><h2 style="font-size:16px;font-weight:400">Set</h2>${grid('<div class="card"><h3>Title</h3><p>Body</p></div>')}`, ["heading-step"]],
	["rows named by a checkbox's label", ticks("text", "muted"), []],
	["rows whose text outshines the checkbox's label", ticks("muted", "text"), ["tone-step"]],
	["a set heading above rows named by a checkbox's label", `<p>Before</p><h2 style="font-size:16px;font-weight:700">Set</h2>${ticks("text", "muted")}`, []],
	["a link whose address is split into parts", `<ul>${'<li><a href="#x"><span class="full">example.<wbr></span><span class="full">com</span></a></li>'.repeat(2)}</ul>`, []],
	["a title and a body on two lines in one look", grid('<div class="card"><span class="full">Title</span><br><span class="full">Body</span></div>'), ["tone-step"]],
	["a title and a body side by side in one look", grid('<div class="card" style="display:flex;gap:8px"><span class="full">Title</span><span class="full">Body</span></div>'), ["tone-step"]],
	["a title at the top of its card, right under other text", '<p>Before</p><div class="card" style="padding:2px 16px;border:1px solid var(--line)"><h3 style="margin-bottom:12px">Title</h3><p>Body</p></div>', []],
	["the same title in a card no one can see", '<p>Before</p><div class="card" style="padding:2px 16px;background:var(--page)"><h3 style="margin-bottom:12px">Title</h3><p>Body</p></div>', ["heading-step"]],
	["a heading closer to the text above it, inside a card", '<div class="card"><p>Before</p><p>More</p><h3 style="margin:2px 0 12px">Title</h3><p>Body</p></div>', ["heading-step"]],
	["a heading right under its section's hairline", '<p>Before</p><section style="border-top:1px solid var(--line);padding-top:2px"><h3 style="margin-bottom:12px">Title</h3><p>Body</p></section>', []],
	["a hero filled with an accent gradient", '<div style="height:400px;background:linear-gradient(var(--accent), var(--page))"><p>Text</p></div>', ["accent-load"]],
];

async function audit(page_, theme, body) {
	await page_.setViewportSize({ width: 1280, height: 800 });
	await page_.setContent(page(theme, body));
	await page_.addScriptTag({ path: AUDIT });
	return page_.evaluate(() => globalThis.auditLayout(document));
}

for (const theme of Object.keys(THEMES)) {
	for (const [name, body, expected] of CASES) {
		test(`separation, ${theme}: ${name}`, async ({ page: page_ }) => {
			const { violations } = await audit(page_, theme, body);
			const hits = violations.filter((v) => SEPARATION.includes(v.contract));
			expect([...new Set(hits.map((v) => v.contract))].sort(), hits.map((v) => v.message).join("\n")).toEqual([...expected].sort());
		});
	}
}

test("opacity on a card dims its title and its body together", async ({ page: page_ }) => {
	const { violations } = await audit(page_, "dark", grid(CARD.replace('class="card"', 'class="card" style="opacity:0.5"')));
	expect(violations.map((v) => v.message).join("\n")).toMatch(/contrast/);
});

test("text on a gradient is counted, not judged", async ({ page: page_ }) => {
	const { violations, unmeasured } = await audit(page_, "dark", grid('<div class="card" style="background:linear-gradient(#111, #222)"><h3>Title</h3><p class="full">Body</p></div>'));
	expect(violations.filter((v) => v.contract === "tone-step")).toEqual([]);
	expect(unmeasured).toBe(4);
});

test("items count as something checked, so a page without primitives is not empty", async ({ page: page_ }) => {
	expect((await audit(page_, "dark", grid(CARD))).primitives).toBe(2);
});

test("a contract that is switched off reports nothing", async ({ page: page_ }) => {
	await audit(page_, "dark", grid('<div class="card"><h3>Title</h3><p class="full">Body</p></div>'));
	const { violations } = await page_.evaluate(() => globalThis.auditLayout(document, { off: ["tone-step"] }));
	expect(violations).toEqual([]);
});

// A real page had 105,000 elements and never finished: every heading was compared with every run.
test("a page with thousands of headings is audited in seconds", async ({ page: page_ }) => {
	test.setTimeout(15_000);
	const { primitives } = await audit(page_, "dark", `<div class="grid">${CARD.repeat(6000)}</div>`);
	expect(primitives).toBe(6000);
});
