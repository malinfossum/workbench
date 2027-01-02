/* ======================================================================
   layout-audit: auditLayout(document, options)
   Checks the layout contracts of the design system primitives in a live page
   and returns what broke, with the measured numbers. A classic script on
   purpose: Playwright, Puppeteer and the browser pane all inject it as a
   <script>, so it assigns globals instead of exporting.
   Test-only. Each scaffold's bundle test fails if "auditLayout" reaches a
   production build.
   ====================================================================== */
(() => {
	const TOLERANCE = 1;
	const CONTROL_FLOOR = 44;
	const VISIBLE = { visibilityProperty: true, checkVisibilityCSS: true };
	const CLIPPING = new Set(["hidden", "clip"]);
	const CLASS_CONTRACTS = {
		"control-row": ".control-row",
		switcher: ".switcher",
		"row-list": ".row-list",
		"card-grid": ".card-grid",
	};
	const ALIGN_CONTRACTS = { row: "control-row", switch: "switcher", rows: "row-list", slots: "card-grid" };
	// data-slot marks a shadcn part whose data-align is not ours (for example
	// InputGroupAddon's data-align="inline-end"), so it is never a group.
	const GROUPS = ".control-row, .switcher, .row-list, .card-grid, [data-align]:not([data-align='label']):not([data-slot])";
	const CONTROLS = [
		"button",
		"select",
		"textarea",
		"summary",
		"[role='button']",
		"input:not([type='checkbox'], [type='radio'], [type='hidden'], [type='range'])",
		".btn",
		".input",
		".select",
		".tab",
		".picker-row",
	].join(", ");

	const px = (n) => `${Math.round(n * 10) / 10} px`;
	const spread = (values) => Math.max(...values) - Math.min(...values);

	// Rendered and bigger than the 1 px box of the visually hidden pattern.
	function shown(el) {
		if (!el.checkVisibility(VISIBLE)) return false;
		const box = el.getBoundingClientRect();
		return box.width > TOLERANCE && box.height > TOLERANCE;
	}

	function labelOf(el) {
		const text = (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
		if (text) return `"${text.length > 40 ? `${text.slice(0, 39)}…` : text}"`;
		return `<${el.localName}>`;
	}

	function selectorOf(el) {
		const parts = [];
		for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
			if (node.id) {
				parts.unshift(`#${CSS.escape(node.id)}`);
				break;
			}
			if (!node.parentElement) {
				parts.unshift(node.localName);
				break;
			}
			parts.unshift(`${node.localName}:nth-child(${[...node.parentElement.children].indexOf(node) + 1})`);
		}
		return parts.join(" > ");
	}

	function boxes(container) {
		return [...container.children].filter(shown).map((el) => ({ el, rect: el.getBoundingClientRect() }));
	}

	// Items whose vertical extents overlap share a visual line.
	function lines(items) {
		const result = [];
		for (const item of [...items].sort((a, b) => a.rect.top - b.rect.top)) {
			const line = result.find((l) => item.rect.top < l.bottom - TOLERANCE && item.rect.bottom > l.top + TOLERANCE);
			if (line) {
				line.items.push(item);
				line.bottom = Math.max(line.bottom, item.rect.bottom);
			} else {
				result.push({ top: item.rect.top, bottom: item.rect.bottom, items: [item] });
			}
		}
		return result;
	}

	function checkRow(container, add) {
		for (const line of lines(boxes(container))) {
			if (line.items.length < 2) continue;
			const heights = line.items.map((i) => i.rect.height);
			const bottoms = line.items.map((i) => i.rect.bottom);
			if (spread(heights) > TOLERANCE || spread(bottoms) > TOLERANCE) {
				const tallest = line.items.reduce((a, b) => (b.rect.height > a.rect.height ? b : a));
				add("control-row", container, `${labelOf(tallest.el)} ${px(Math.max(...heights))} vs ${px(Math.min(...heights))}, bottoms ${px(spread(bottoms))} apart`);
			}
		}
	}

	function checkSwitch(container, add) {
		const items = boxes(container);
		if (items.length < 2) return;
		const rows = lines(items);
		if (rows.length !== 1 && rows.length !== items.length) {
			add("switcher", container, `${items.length} items in ${rows.length} rows (${rows.map((r) => r.items.length).join(" + ")}); all side by side or all stacked`);
		}
	}

	function checkRows(container, add) {
		const pairs = [];
		for (const row of boxes(container)) {
			const parts = [...row.el.children].filter(shown);
			if (parts.length < 2) continue;
			const content = parts[0].getBoundingClientRect();
			const actions = parts[parts.length - 1].getBoundingClientRect();
			pairs.push({ beside: actions.top < content.bottom - TOLERANCE, left: actions.left });
		}
		const beside = pairs.filter((p) => p.beside).length;
		if (beside > 0 && beside < pairs.length) {
			add("row-list", container, `${beside} rows with actions beside, ${pairs.length - beside} below; one arrangement for all rows`);
		} else if (pairs.length > 1 && spread(pairs.map((p) => p.left)) > TOLERANCE) {
			add("row-list", container, `action column left edges ${px(spread(pairs.map((p) => p.left)))} apart`);
		}
	}

	function checkSlots(container, add) {
		// A subgrid has no implicit rows: parts beyond --card-slots pile into the last slot.
		for (const card of boxes(container)) {
			const slots = Number.parseInt(getComputedStyle(card.el).getPropertyValue("--card-slots"), 10);
			const parts = [...card.el.children].filter((s) => s.checkVisibility(VISIBLE)).length;
			if (slots > 0 && parts > slots) {
				add("card-grid", card.el, `${labelOf(card.el)} has ${parts} parts but --card-slots is ${slots}; the extra parts overlap the last slot`);
			}
		}
		for (const line of lines(boxes(container))) {
			if (line.items.length < 2) continue;
			// An empty slot element still takes its grid track, so count by rendering, not by size.
			const slots = line.items.map((card) => [...card.el.children].filter((s) => s.checkVisibility(VISIBLE)).map((s) => s.getBoundingClientRect().top));
			const count = Math.max(...slots.map((s) => s.length));
			for (let k = 0; k < count; k++) {
				const tops = slots.filter((s) => s.length > k).map((s) => s[k]);
				if (tops.length > 1 && spread(tops) > TOLERANCE) {
					add("card-grid", container, `slot ${k + 1} tops ${px(spread(tops))} apart across ${tops.length} cards in one row`);
				}
			}
		}
	}

	const CHECKS = { "control-row": checkRow, switcher: checkSwitch, "row-list": checkRows, "card-grid": checkSlots };

	const lookOf = (el) => {
		const { fontWeight, fontSize, color } = getComputedStyle(el);
		return `weight ${fontWeight}, size ${fontSize}, color ${color}`;
	};

	// The looks of the visible text in el, most common first. A wrapper's own style
	// says nothing when a child sets the weight, size or color. el's own look goes in
	// first, so it wins a tie and stands in when el shows no text (an input, an icon).
	function textLooks(el) {
		const own = lookOf(el);
		const looks = new Map([[own, 0]]);
		const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
		while (walker.nextNode()) {
			const text = walker.currentNode;
			const length = text.data.replace(/\s+/g, "").length;
			if (length === 0 || !textShown(text, el)) continue;
			const look = lookOf(text.parentElement);
			looks.set(look, (looks.get(look) ?? 0) + length);
		}
		const used = [...looks].filter(([, length]) => length > 0).sort((a, b) => b[1] - a[1]);
		return used.length > 0 ? used.map(([look]) => look) : [own];
	}

	// Whether a text node is painted, going by the boxes of the text itself. shown()
	// can't answer that: the parent's box can be empty (floated text) or missing
	// (display: contents) while the text shows, and full while it doesn't (a canvas).
	// Covers a fixed list of hiding patterns, the one in the README.
	function textShown(text, root) {
		if (getComputedStyle(text.parentElement).visibility !== "visible") return false;
		// checkVisibility() catches the elements in a closed details, not its bare text.
		// CSS can show the content anyway, so ask the box that holds it.
		const closed = text.parentElement.closest("details:not([open])");
		const skipped = closed && getComputedStyle(closed, "::details-content").contentVisibility === "hidden";
		if (skipped && !closed.querySelector(":scope > summary")?.contains(text)) return false;
		const range = text.ownerDocument.createRange();
		range.selectNodeContents(text);
		const box = range.getBoundingClientRect();
		if (box.width === 0 || box.height === 0) return false;
		for (let node = text.parentElement; node !== root; node = node.parentElement) {
			if (hidesText(node, root)) return false;
		}
		return !hidesText(root, root);
	}

	// Skipped by the browser, or one of the visually hidden patterns: a 1 px box that
	// clips, or a clip-path that leaves nothing.
	// Opacity counts below root only: a label that is still fading in is a label all the same.
	function hidesText(el, root) {
		const { display, opacity, overflowX, overflowY, clipPath } = getComputedStyle(el);
		if (display === "contents") return false;
		if (!el.checkVisibility() || /^inset\((50|100)%\)$/.test(clipPath)) return true;
		if (opacity === "0" && el !== root) return true;
		if (display === "inline") return false;
		const box = el.getBoundingClientRect();
		return (CLIPPING.has(overflowX) && box.width <= TOLERANCE) || (CLIPPING.has(overflowY) && box.height <= TOLERANCE);
	}

	// One part of the label that stands off is enough: "Price" may carry a muted hint.
	function checkLabel(label, value, add) {
		if (!value) {
			add("label", label, `${labelOf(label)} has no value element after it`);
			return;
		}
		const [common] = textLooks(value);
		if (textLooks(label).every((look) => look === common)) add("label", label, `${labelOf(label)} looks like its value (${common})`);
	}

	function checkFloor(container, add, checked) {
		for (const control of container.querySelectorAll(CONTROLS)) {
			if (checked.has(control) || !shown(control)) continue;
			checked.add(control);
			const height = control.getBoundingClientRect().height;
			if (height < CONTROL_FLOOR - TOLERANCE) add("control-floor", control, `${labelOf(control)} ${px(height)} tall, under ${CONTROL_FLOOR} px`);
		}
	}

	function checkClipped(container, add) {
		for (const el of [container, ...container.querySelectorAll("*")]) {
			if (!shown(el) || !el.textContent.trim()) continue;
			const style = getComputedStyle(el);
			const clipsX = CLIPPING.has(style.overflowX) && el.scrollWidth > el.clientWidth + TOLERANCE;
			const clipsY = CLIPPING.has(style.overflowY) && el.scrollHeight > el.clientHeight + TOLERANCE;
			if (clipsX || clipsY) {
				add("clipped-text", el, `${labelOf(el)} needs ${px(el.scrollWidth)} x ${px(el.scrollHeight)} but its box is ${px(el.clientWidth)} x ${px(el.clientHeight)}`);
			}
		}
	}

	function checkPage(doc, add) {
		const root = doc.documentElement;
		if (!doc.body || root.scrollWidth <= root.clientWidth) return;
		const wide = [...doc.body.querySelectorAll("*")].filter((el) => shown(el) && el.getBoundingClientRect().right > root.clientWidth + TOLERANCE);
		const leaves = wide.filter((el) => !wide.some((other) => other !== el && el.contains(other)));
		add("no-sideways-scroll", leaves[0] ?? doc.body, `page is ${px(root.scrollWidth)} wide in a ${px(root.clientWidth)} viewport (${leaves.length} elements stick out)`);
	}

	/* --- Separation: tone-step, item-gap, heading-step, accent-load ---------
	   These four scan the whole page, so a page with no primitives still gets them.
	   Limits are calibrated, not chosen: README, "Calibration". */
	const LIMITS = {
		inkStep: 0.12, // OKLCH lightness a title leads its body by
		gap: 12, // px between neighbors without a visible edge
		headingRatio: 1.15, // heading size over the size of the text after it
		headingWeight: 200, // or this much heavier
		edge: 0.03, // OKLab distance that makes a border or surface visible
		chroma: 0.04, // OKLCH chroma above this is an accent
		accentShare: 0.25, // share of the viewport one accent fill may cover; a wrapped button takes 0.19
		markArea: 940, // px², icons, dots and small pills keep their accent
		pillArea: 4000, // px², a badge or chip
	};
	const HEADINGS = "h1, h2, h3, h4, h5, h6, [role='heading']";
	const STEPPED_HEADINGS = "h1, h2, h3, h4, [role='heading']";
	const TEXT_CONTROLS = "button, .btn, [role='button'], input, select, textarea";
	const FULL_INK = "dt, th, label, legend, [data-align='label']";
	const RUNNING_TEXT = "p, li, dd, blockquote, figcaption, .prose";
	const NOT_ITEMS = "nav, tr, td, th, thead, tbody, tfoot, option, dt, dd, p, script, style, template";
	const MEDIA = "img, video, canvas, svg, picture, iframe";
	const LANDMARK = "main, header, footer, aside, nav, [role='main'], [role='dialog'], dialog";
	const CHOSEN = ":checked, [aria-checked='true'], [aria-selected='true'], [aria-pressed='true']";
	const STATUS_TOKENS = ["--success", "--warning", "--danger", "--info"].flatMap((t) => [t, `${t}-text`]);
	const STATE_CLASS = /^(is|has)-|^(active|current|open|selected|disabled)$/;
	const CSS_COLOR = /(?:rgba?|hsla?|color|oklch|oklab|lch|lab)\([^()]*\)/g;

	const two = (n) => (Math.round(n * 100) / 100).toFixed(2);
	const areaOf = (el) => {
		const { width, height } = el.getBoundingClientRect();
		return width * height;
	};
	// closest(), but never the item itself: a card built as a <button> is still a card.
	const inside = (el, selector, item) => {
		const hit = el.closest(selector);
		return hit !== null && hit !== item && (!item || item.contains(hit));
	};

	// The label of a checkbox or radio is the name of its row, as a heading would be.
	const namesRow = (el, item) => {
		const label = el.closest("label");
		return label !== null && label !== item && (!item || item.contains(label)) && (label.control?.matches("[type='checkbox'], [type='radio']") ?? false);
	};

	function oklab(rgb) {
		const [r, g, b] = rgb.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
		const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
		const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
		const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
		return [
			0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
			1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
			0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
		];
	}
	const chromaOf = (rgb) => Math.hypot(...oklab(rgb).slice(1));
	const distance = (a, b) => Math.hypot(...oklab(a).map((c, i) => c - oklab(b)[i]));
	function contrast(a, b) {
		const [hi, lo] = [a, b]
			.map((rgb) => rgb.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)))
			.map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b)
			.sort((x, y) => y - x);
		return (hi + 0.05) / (lo + 0.05);
	}

	// Reads the color the visitor sees. A 1 px canvas turns any CSS color into bytes,
	// so oklch(), color() and color-mix() need no parser.
	function createPainter(doc) {
		const canvas = doc.createElement("canvas");
		canvas.width = 1;
		canvas.height = 1;
		const context = canvas.getContext("2d", { willReadFrequently: true });
		const cache = new Map();
		const rgba = (color) => {
			if (!cache.has(color)) {
				context.clearRect(0, 0, 1, 1);
				context.fillStyle = "#000";
				context.fillStyle = color;
				context.fillRect(0, 0, 1, 1);
				cache.set(color, [...context.getImageData(0, 0, 1, 1).data]);
			}
			return cache.get(color);
		};
		const mix = (top, under, alpha) => top.map((c, i) => c * alpha + under[i] * (1 - alpha));
		const over = (color, under) => {
			const [r, g, b, a] = rgba(color);
			return mix([r, g, b], under, a / 255);
		};
		// The pixel at el: every ancestor's background from the root down, then the ink.
		// Opacity applies to a whole subtree, so each level is mixed with what was behind it.
		const pixel = (el, ink) => {
			const chain = [];
			for (let node = el; node; node = node.parentElement) chain.push(getComputedStyle(node));
			const paint = (level, behind) => {
				const own = over(chain[level].backgroundColor, behind);
				let result = own;
				if (level > 0) result = paint(level - 1, own);
				else if (ink) result = over(ink, own);
				return mix(result, behind, Number(chain[level].opacity));
			};
			return paint(chain.length - 1, [255, 255, 255]);
		};
		// False when an image or gradient lies between el and the first opaque color behind it.
		const measurable = (el) => {
			for (let node = el; node; node = node.parentElement) {
				const { backgroundImage, backgroundColor } = getComputedStyle(node);
				if (backgroundImage !== "none") return false;
				if (rgba(backgroundColor)[3] === 255) return true;
			}
			return true;
		};
		return { rgba, over, pixel, measurable };
	}

	// A skip link waits above or left of the page, where no one can scroll to.
	const parked = (box, view) => box.bottom + view.scrollY <= 0 || box.right + view.scrollX <= 0;

	// Every visible element with text of its own, in DOM order. A bold word or an inline
	// count inside another run is nested: it belongs to the run around it. So does the
	// second half of a word that two inline elements share ("example." and "com").
	function collectRuns(doc, painter) {
		const runs = new Map();
		const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
		while (walker.nextNode()) {
			const text = walker.currentNode;
			const el = text.parentElement;
			if (!text.data.trim() || el.closest("svg, script, style, noscript") || !textShown(text, doc.documentElement)) continue;
			const range = doc.createRange();
			range.selectNodeContents(text);
			const box = range.getBoundingClientRect();
			if (parked(box, doc.defaultView)) continue;
			const run = runs.get(el);
			if (run) {
				run.top = Math.min(run.top, box.top);
				run.bottom = Math.max(run.bottom, box.bottom);
				run.left = Math.min(run.left, box.left);
				run.right = Math.max(run.right, box.right);
				continue;
			}
			const style = getComputedStyle(el);
			const ink = painter.pixel(el, style.color);
			const back = painter.pixel(el);
			runs.set(el, {
				el,
				top: box.top,
				bottom: box.bottom,
				left: box.left,
				right: box.right,
				size: Number.parseFloat(style.fontSize),
				weight: Number.parseFloat(style.fontWeight),
				measured: painter.measurable(el),
				step: Math.abs(oklab(ink)[0] - oklab(back)[0]),
				contrast: contrast(ink, back),
				accent: chromaOf(ink) > LIMITS.chroma,
				ink,
			});
		}
		const splitWord = (run) => {
			const start = runs.get(run.el.previousSibling);
			if (!start || [start, run].some(({ el }) => getComputedStyle(el).display !== "inline")) return false;
			return start.size === run.size && start.weight === run.weight && distance(start.ink, run.ink) === 0 && !/\s$/.test(start.el.textContent) && !/^\s/.test(run.el.textContent);
		};
		for (const run of runs.values()) {
			run.nested = splitWord(run);
			let node = run.el;
			while (getComputedStyle(node).display.startsWith("inline") && node.parentElement && !run.nested) {
				node = node.parentElement;
				run.nested = runs.has(node);
			}
		}
		return [...runs.values()];
	}

	// Siblings that repeat: the children of .card-grid and .row-list, list items, and
	// elements that share a tag and a class (state classes aside) or a component marker.
	function collectGroups(doc, runs) {
		const held = new Map();
		for (const run of runs) {
			for (let node = run.nested ? null : run.el; node; node = node.parentElement) held.set(node, (held.get(node) ?? 0) + 1);
		}
		const marks = (el) => [
			...[...el.classList].filter((name) => !STATE_CLASS.test(name)),
			...["data-slot", "data-component"].filter((name) => el.hasAttribute(name)).map((name) => `${name}=${el.getAttribute(name)}`),
		];
		const groups = [];
		for (const parent of [doc.body, ...doc.body.querySelectorAll("*")]) {
			if (parent.childElementCount < 2 || parent.closest("nav, .prose, svg")) continue;
			const marked = parent.matches(".card-grid, .row-list");
			const found = [];
			for (const el of parent.children) {
				if (el.matches(NOT_ITEMS) || !shown(el)) continue;
				const own = marks(el);
				const group = found.find((g) => marked || (g.tag === el.localName && (el.localName === "li" || own.some((m) => g.marks.has(m)))));
				if (group) {
					group.els.push(el);
					for (const m of own) group.marks.add(m);
				} else {
					found.push({ tag: el.localName, marks: new Set(own), els: [el] });
				}
			}
			for (const { els } of found) {
				if (els.length < 2) continue;
				const items = els.map((el) => (held.get(el) >= 2 ? el : null));
				if (items.some(Boolean)) groups.push(items);
			}
		}
		return groups;
	}

	function hasBox(el, painter) {
		const { backgroundColor, borderTopWidth, borderTopStyle } = getComputedStyle(el);
		return painter.rgba(backgroundColor)[3] > 0 || (borderTopStyle !== "none" && Number.parseFloat(borderTopWidth) > 0);
	}

	// Inside a badge or chip: a small box with its own fill or border.
	function inPill(el, item, painter) {
		for (let node = el; node && node !== item; node = node.parentElement) {
			if (hasBox(node, painter)) return areaOf(node) < LIMITS.pillArea;
		}
		return false;
	}

	function checkTone(item, own, painter, add, note) {
		const body = own.filter((run) => !run.nested && run.measured && !inside(run.el, TEXT_CONTROLS, item) && !inPill(run.el, item, painter));
		const plain = body.filter((run) => !inside(run.el, FULL_INK, item));
		const title = plain.find((run) => inside(run.el, HEADINGS, item)) ?? body.filter((run) => plain.includes(run) || namesRow(run.el, item)).sort((a, b) => b.size - a.size || b.weight - a.weight)[0];
		if (!title) return;
		for (const run of plain) {
			const large = run.size >= 24 || (run.size >= 18.66 && run.weight >= 700);
			const floor = large ? 3 : 4.5;
			if (run.contrast < floor) add("tone-step", run.el, `${labelOf(run.el)} has contrast ${two(run.contrast)}:1, under ${floor}:1`);
		}
		// "Tick it off" in a card's foot is a control. A link around the title is the card itself.
		const action = (el) => {
			const link = el.closest("a");
			return link !== null && link !== item && item.contains(link) && !link.contains(title.el) && !inside(link, RUNNING_TEXT, item);
		};
		const others = plain.filter(
			(run) => run !== title && !run.accent && !action(run.el) && !inside(run.el, HEADINGS, item) && !(run.el.matches("strong, b") && inside(run.el, RUNNING_TEXT, item)),
		);
		if (others.length === 0) return;
		const nearest = others.reduce((a, b) => (b.step > a.step ? b : a));
		const lead = title.step - nearest.step;
		if (!title.accent) {
			note("tone-step", "inkStep", lead, item);
			if (lead < LIMITS.inkStep) {
				add("tone-step", item, `title ${labelOf(title.el)} has ink distance ${two(title.step)} and ${labelOf(nearest.el)} ${two(nearest.step)}; the title must lead by ${LIMITS.inkStep}`);
			}
		}
		const same = others.find((run) => run.size === title.size && run.weight === title.weight);
		if (same) add("tone-step", item, `title ${labelOf(title.el)} and ${labelOf(same.el)} share size ${title.size}px and weight ${title.weight}; color alone disappears in forced colors`);
	}

	// The box the visitor sees: a bare li around one chip shows the chip's edge.
	function faceOf(el, painter) {
		const only = el.firstElementChild;
		if (el.childElementCount !== 1 || hasBox(el, painter) || !shown(only)) return el;
		const [a, b] = [el.getBoundingClientRect(), only.getBoundingClientRect()];
		const same = ["top", "right", "bottom", "left"].every((side) => Math.abs(a[side] - b[side]) <= TOLERANCE);
		return same ? faceOf(only, painter) : el;
	}

	// What an item looks like from outside: does this side carry a line, does its surface show?
	function edgeOf(el, painter) {
		const style = getComputedStyle(el);
		const behind = painter.pixel(el.parentElement);
		const seen = (color) => distance(painter.over(color, behind), behind) >= LIMITS.edge;
		const ring = style.boxShadow.match(/^((?:rgba?|color|oklch|oklab|lch|lab)\([^()]*\)) 0px 0px 0px ([\d.]+)px/);
		const ringed = ring !== null && Number.parseFloat(ring[2]) >= 1 && seen(ring[1]);
		const line = (side) => ringed || (Number.parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== "none" && seen(style[`border${side}Color`]));
		const surface = painter.pixel(el);
		return { line, surface, raised: style.backgroundImage !== "none" || distance(surface, behind) >= LIMITS.edge };
	}

	// The box without its padding: inside a bare item, padding is the air between rows.
	function airBox(el) {
		const box = el.getBoundingClientRect();
		const style = getComputedStyle(el);
		const pad = (side) => Number.parseFloat(style[`padding${side}`]) + Number.parseFloat(style[`border${side}Width`]);
		return { top: box.top + pad("Top"), bottom: box.bottom - pad("Bottom"), left: box.left + pad("Left"), right: box.right - pad("Right") };
	}
	const apart = (a, b) => ({ x: Math.max(b.left - a.right, a.left - b.right), y: Math.max(b.top - a.bottom, a.top - b.bottom) });

	function checkGaps(items, painter, add, note) {
		if (items.every((el) => el === null || areaOf(el) < LIMITS.pillArea)) return;
		for (let i = 1; i < items.length; i++) {
			const [a, b] = [items[i - 1], items[i]];
			if (!a || !b) continue;
			const [faceA, faceB] = [faceOf(a, painter), faceOf(b, painter)];
			const [edgeA, edgeB] = [edgeOf(faceA, painter), edgeOf(faceB, painter)];
			const drawn = apart(a.getBoundingClientRect(), b.getBoundingClientRect());
			const stacked = drawn.y >= drawn.x;
			const lined = stacked ? edgeA.line("Bottom") || edgeB.line("Top") : edgeA.line("Right") || edgeB.line("Left");
			// Two raised items that touch need surfaces that differ from each other.
			const split = Math.max(drawn.x, drawn.y) >= 1 ? edgeA.raised || edgeB.raised : distance(edgeA.surface, edgeB.surface) >= LIMITS.edge;
			if (lined || split) continue;
			const air = apart(airBox(faceA), airBox(faceB));
			const gap = Math.max(air.x, air.y);
			note("item-gap", "gap", gap, b);
			if (gap < LIMITS.gap - TOLERANCE / 2) add("item-gap", b, `${labelOf(a)} and ${labelOf(b)} are ${px(gap)} apart with no visible edge; at least ${LIMITS.gap} px, a hairline or a surface`);
		}
	}

	// The index of the first entry in a sorted list that passes, or the list's length.
	function firstIndex(sorted, passes) {
		let [low, high] = [0, sorted.length];
		while (low < high) {
			const middle = (low + high) >> 1;
			if (passes(sorted[middle])) high = middle;
			else low = middle + 1;
		}
		return low;
	}

	const findFrom = (list, start, passes) => {
		for (let index = start; index < list.length; index++) if (passes(list[index])) return list[index];
		return null;
	};

	// A page can hold thousands of headings and tens of thousands of boxes, so each
	// heading searches sorted lists and stops at the first box that counts.
	function checkHeadings(doc, runs, painter, add, note) {
		// A control's text sits inside its box, so the box is what the eye measures to.
		const boxed = runs.filter((run) => !run.nested).map((run) => {
			const control = run.el.closest(TEXT_CONTROLS);
			if (!control) return run;
			const { top, bottom, left, right } = control.getBoundingClientRect();
			return { ...run, top, bottom, left, right };
		});
		// Images, and every box with a fill or a line of its own: a card starts at its edge.
		const drawn = [...doc.body.querySelectorAll("*")].filter((el) => !el.closest("svg svg, h1, h2, h3, h4") && shown(el) && (el.matches(`${MEDIA}, hr`) || hasBox(el, painter))).map((el) => {
			const { top, bottom, left, right } = el.getBoundingClientRect();
			return { el, top, bottom, left, right };
		});
		const edges = new Map();
		const openTop = (el) => {
			if (!edges.has(el)) {
				const edge = edgeOf(el, painter);
				edges.set(el, !edge.raised && !edge.line("Top"));
			}
			return edges.get(el);
		};
		const partsOf = new Map();
		for (const [index, run] of boxed.entries()) {
			for (let node = run.el.closest(STEPPED_HEADINGS); node; node = node.parentElement?.closest(STEPPED_HEADINGS)) {
				if (!partsOf.has(node)) partsOf.set(node, { parts: [] });
				partsOf.get(node).parts.push(run);
				partsOf.get(node).end = index + 1;
			}
		}
		const fromBelow = [...boxed, ...drawn].sort((a, b) => b.bottom - a.bottom);
		const fromAbove = [...drawn].sort((a, b) => a.top - b.top);
		for (const heading of doc.body.querySelectorAll(STEPPED_HEADINGS)) {
			if (!partsOf.has(heading)) continue;
			const { parts, end } = partsOf.get(heading);
			const own = parts.reduce((a, b) => (b.size > a.size ? b : a));
			const top = Math.min(...parts.map((run) => run.top));
			const bottom = Math.max(...parts.map((run) => run.bottom));
			const landmark = heading.closest(LANDMARK);
			// Runs are in DOM order. One that holds the heading has text after it, but does not follow it.
			const follows = (run) => run.top >= bottom - TOLERANCE && !run.el.contains(heading) && run.el.closest(LANDMARK) === landmark;
			const first = findFrom(boxed, end, follows);
			// A set heading over card titles is compared with the cards' text: two headings may share a size.
			const next = findFrom(boxed, end, (run) => follows(run) && !run.el.closest(HEADINGS) && !namesRow(run.el));
			if (!next) continue;
			const ratio = own.size / next.size;
			const heavier = own.weight - next.weight;
			if (heavier < LIMITS.headingWeight) {
				note("heading-step", "headingRatio", ratio, heading);
				if (ratio < LIMITS.headingRatio) add("heading-step", heading, `${labelOf(heading)} is ${px(own.size)}/${own.weight} and the text after it ${px(next.size)}/${next.weight}; ${LIMITS.headingRatio} times the size or ${LIMITS.headingWeight} heavier`);
			}
			const comparable = own.measured && next.measured && !next.el.closest(TEXT_CONTROLS) && !inPill(next.el, null, painter);
			if (comparable && own.step < next.step - 0.01) add("heading-step", heading, `${labelOf(heading)} has ink distance ${two(own.step)}, weaker than the text after it at ${two(next.step)}`);
			// In a card grid the subgrid places the parts, so the space is not the heading's own.
			if (heading.parentElement.closest(".card-grid, [data-align='slots']")) continue;
			// An eyebrow (small first line of the heading's own group) is part of the heading.
			const opener = heading.parentElement.querySelector("*");
			const eyebrow = (box) => box.el.matches(".eyebrow") || box.el.closest("hgroup") !== null || (!(box.size >= own.size) && heading.previousElementSibling === opener && opener.contains(box.el) && opener.matches("p, span"));
			// A surface or a line across the top already parts the heading from what lies above it.
			let sheet = heading.parentElement;
			while (sheet !== doc.body && openTop(sheet)) sheet = sheet.parentElement;
			const beside = (box) => box.left < own.right && box.right > own.left && !box.el.contains(heading);
			const above = findFrom(fromBelow, firstIndex(fromBelow, (box) => box.bottom <= top + TOLERANCE), (box) => sheet.contains(box.el) && beside(box) && !heading.contains(box.el) && !eyebrow(box) && box.el.closest(LANDMARK) === landmark);
			if (!above) continue;
			const before = top - above.bottom;
			const below = findFrom(fromAbove, firstIndex(fromAbove, (box) => box.top >= bottom - TOLERANCE), beside);
			const after = Math.min(first.top, below?.top ?? Infinity) - bottom;
			if (before <= after) add("heading-step", heading, `${labelOf(heading)} has ${px(before)} above and ${px(after)} below; it must sit closer to its own content`);
		}
	}

	function checkAccent(doc, runs, painter, add, note) {
		const root = getComputedStyle(doc.documentElement);
		const body = getComputedStyle(doc.body);
		const status = STATUS_TOKENS.map((token) => body.getPropertyValue(token).trim() || root.getPropertyValue(token).trim()).filter(Boolean).map((color) => painter.rgba(color).slice(0, 3).join());
		const signals = (el) => status.includes(painter.rgba(getComputedStyle(el).color).slice(0, 3).join()) && (el.closest("[role='alert'], [role='status']") !== null || (el.parentElement.querySelector("svg, img, .icon") ?? el.querySelector("svg, img, .icon")) !== null);
		for (const run of runs) {
			if (!run.measured || !run.accent) continue;
			const { el } = run;
			if (el.closest(`pre, code, ${TEXT_CONTROLS}`) || inPill(el, null, painter) || (run.right - run.left) * (run.bottom - run.top) < LIMITS.markArea || signals(el)) continue;
			if (el.closest("a")?.closest(RUNNING_TEXT)) continue;
			note("accent-load", "chroma", chromaOf(run.ink), el);
			add("accent-load", el, `${labelOf(el)} is accent text (chroma ${two(chromaOf(run.ink))}) outside a link in running text`);
		}
		const view = doc.defaultView.innerWidth * doc.defaultView.innerHeight;
		for (const el of [doc.body, ...doc.body.querySelectorAll("*")]) {
			if (el.matches(`${MEDIA}, ${CHOSEN}, input, select, textarea`) || el.closest("svg") || !shown(el) || parked(el.getBoundingClientRect(), doc.defaultView)) continue;
			const { backgroundColor, backgroundImage } = getComputedStyle(el);
			const stops = backgroundImage === "none" ? [] : (backgroundImage.match(CSS_COLOR) ?? []);
			if (painter.rgba(backgroundColor)[3] === 0 && stops.length === 0) continue;
			const behind = painter.pixel(el);
			const chroma = Math.max(chromaOf(behind), ...stops.map((color) => chromaOf(painter.over(color, behind))));
			if (chroma <= LIMITS.chroma) continue;
			const share = areaOf(el) / view;
			note("accent-load", "accentShare", share, el);
			if (share > LIMITS.accentShare) add("accent-load", el, `${labelOf(el)} fills ${Math.round(share * 100)} % of the viewport with an accent; at most ${Math.round(LIMITS.accentShare * 100)} %`);
		}
	}

	// Returns how many items it checked, and how many runs sat on an image it can't read.
	function checkSeparation(doc, add, note) {
		if (!doc.body) return { items: 0, unmeasured: 0 };
		const painter = createPainter(doc);
		const runs = collectRuns(doc, painter);
		const groups = collectGroups(doc, runs);
		const items = new Set(groups.flat().filter(Boolean));
		const owned = new Map([...items].map((el) => [el, []]));
		for (const run of runs) {
			let node = run.el;
			while (node && !items.has(node)) node = node.parentElement;
			if (node) owned.get(node).push(run);
		}
		for (const [item, own] of owned) checkTone(item, own, painter, add, note);
		for (const group of groups) checkGaps(group, painter, add, note);
		checkHeadings(doc, runs, painter, add, note);
		checkAccent(doc, runs, painter, add, note);
		return { items: items.size, unmeasured: runs.filter((run) => !run.measured).length };
	}

	function contractsOf(el, add) {
		const found = new Set();
		for (const [name, selector] of Object.entries(CLASS_CONTRACTS)) if (el.matches(selector)) found.add(name);
		const align = el.getAttribute("data-align");
		// A shadcn part (data-slot) carries its own data-align values; not a typo of ours.
		if (align !== null && align !== "label" && !el.hasAttribute("data-slot")) {
			if (ALIGN_CONTRACTS[align]) found.add(ALIGN_CONTRACTS[align]);
			else add("data-align", el, `unknown contract "${align}"; use row, switch, rows, slots or label`);
		}
		return found;
	}

	// A known entry names one component. One that matches the root, body or main,
	// or a wrapper that contains main (#root, body > *, .app-shell), would silence
	// the whole page, so it is refused.
	function matchKnown(doc, found, known) {
		const page = [doc.documentElement, doc.body, doc.querySelector("main")].filter(Boolean);
		const root = doc.querySelector("main") ?? doc.body;
		return known.filter((entry) => {
			let whole;
			try {
				whole = page.some((el) => el.matches(entry.selector)) || root?.closest(entry.selector) != null;
			} catch {
				throw new Error(`known entry has an invalid selector: ${entry.selector}`);
			}
			if (whole) throw new Error(`known entry selector covers the whole page: ${entry.selector}; name the component instead`);
			let hits = 0;
			for (const v of found) {
				if (v.contract !== entry.contract) continue;
				let inside;
				try {
					inside = v.el.closest(entry.selector) !== null;
				} catch {
					throw new Error(`known entry has an invalid selector: ${entry.selector}`);
				}
				if (inside) {
					v.known = true;
					hits += 1;
				}
			}
			return hits === 0;
		});
	}

	function outline(doc, violations) {
		if (!doc.getElementById("layout-audit-outline")) {
			const style = doc.createElement("style");
			style.id = "layout-audit-outline";
			style.textContent = "[data-layout-violation] { outline: 3px solid #e5484d !important; outline-offset: 2px !important; }";
			doc.head.append(style);
		}
		for (const v of violations) v.el.setAttribute("data-layout-violation", v.contract);
	}

	globalThis.auditLayout = (doc = document, { known = [], off = [], mark = false, measure = false } = {}) => {
		const found = [];
		const keys = new Set();
		const add = (contract, el, detail) => {
			if (off.includes(contract)) return;
			const selector = selectorOf(el);
			const key = `${contract} ${selector} ${detail}`;
			if (keys.has(key)) return;
			keys.add(key);
			found.push({ contract, selector, message: `${contract}: ${detail}`, el, known: false });
		};

		let primitives = 0;
		const floorChecked = new Set();
		for (const container of doc.querySelectorAll(GROUPS)) {
			if (!container.checkVisibility(VISIBLE)) continue;
			const contracts = contractsOf(container, add);
			if (contracts.size === 0) continue;
			const box = container.getBoundingClientRect();
			const items = [...container.children].filter((c) => c.checkVisibility(VISIBLE));
			// A query container sized from its content collapses to its own gaps, not
			// to zero (a row-list as a flex item is 16 px wide), so its rows spill out.
			const contained = getComputedStyle(container).containerType !== "normal";
			const squeezed = contained && container.scrollWidth > container.clientWidth + TOLERANCE;
			if (box.width <= TOLERANCE || box.height <= TOLERANCE || squeezed) {
				// An empty primitive is fine; one that holds items in a zero box is a bug.
				const count = `${items.length} ${items.length === 1 ? "item" : "items"}`;
				const size = `${Math.round(box.width * 10) / 10} x ${px(box.height)}`;
				const needs = squeezed ? ` (content needs ${px(container.scrollWidth)})` : "";
				for (const contract of contracts) {
					if (items.length > 0) add(contract, container, `${count} in a collapsed or overflowing ${size} box${needs}`);
				}
				if (items.length > 0) primitives += contracts.size;
				continue;
			}
			primitives += contracts.size;
			for (const contract of contracts) CHECKS[contract](container, add);
			checkFloor(container, add, floorChecked);
			checkClipped(container, add);
		}

		for (const label of doc.querySelectorAll("dt, [data-align='label']")) {
			if (!shown(label)) continue;
			const next = label.nextElementSibling;
			if (label.localName === "dt" && next?.localName === "dt") continue;
			primitives += 1;
			const value = label.localName === "dt" ? (next?.localName === "dd" ? next : null) : next;
			checkLabel(label, value, add);
		}

		const measures = [];
		const note = (contract, limit, value, el) => {
			if (measure) measures.push({ contract, limit, value, selector: selectorOf(el) });
		};
		const { items, unmeasured } = checkSeparation(doc, add, note);
		primitives += items;

		checkPage(doc, add);
		const stale = matchKnown(doc, found, known);
		if (mark) outline(doc, found.filter((v) => !v.known));
		return {
			primitives,
			violations: found.map((v) => ({ contract: v.contract, selector: v.selector, message: v.message, known: v.known })),
			stale,
			unmeasured,
			...(measure && { measures }),
		};
	};
})();
