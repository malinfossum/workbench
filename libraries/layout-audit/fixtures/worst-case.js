/* Fills worst-case.html with the data set named in ?data=. Only values change
   between data sets, so a failure in one of them is a failure of the layout. */
import { DATA } from "./worst-case-data.js";

const $ = (id) => document.getElementById(id);
const clone = (id) => $(id).content.firstElementChild.cloneNode(true);

// A missing value takes its element with it. In a dl that is the whole pair, so no
// label stands without a value. The name is required: its h3 holds the card's first slot.
function fill(node, item) {
	for (const el of node.querySelectorAll("[data-field]")) {
		const value = item[el.dataset.field];
		if (value) el.textContent = value;
		else (el.closest("dl > div") ?? el).remove();
	}
	for (const list of node.querySelectorAll("dl")) if (!list.children.length) list.remove();
	for (const el of node.querySelectorAll("[data-list]")) {
		for (const value of item[el.dataset.list] ?? []) {
			const badge = document.createElement("span");
			badge.className = "badge";
			badge.textContent = value;
			el.append(badge);
		}
	}
	return node;
}

const name = new URLSearchParams(location.search).get("data");
const data = DATA[name];
if (!data) {
	const problem = name === null ? "Add ?data= to the address" : `Unknown data set "${name}"`;
	const message = `${problem}, use one of: ${Object.keys(DATA).join(", ")}`;
	$("title").textContent = message;
	throw new Error(message);
}

$("title").textContent = data.title;
$("area").append(...data.areas.map((area) => new Option(area)));
$("contacts").append(
	...data.contacts.map((label) => {
		const link = clone("contact");
		link.textContent = label;
		return link;
	}),
);
$("services").append(...data.services.map((item) => fill(clone("service"), item)));
$("saved").append(...data.services.map((item) => fill(clone("saved-row"), item)));
const empty = data.services.length === 0;
$("services-empty").hidden = $("saved-empty").hidden = !empty;
// An empty list would still take a place in the stack and double the gap under its heading.
$("services").hidden = $("saved").hidden = empty;
