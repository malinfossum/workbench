/* Worst-case data for worst-case.html. The services are made up, but each value
   could turn up in a real register: no lorem ipsum and no 500-character words.
   The three- and six-digit numbers are real public helplines, so never link them. */

const SHORT = {
	name: "Legevakt",
	tags: ["Døgnåpen"],
	about: "Akutt hjelp når fastlegen er stengt.",
	address: "Storgata 40",
	email: "post@example.no",
	hours: "Hele døgnet",
	phone: "Ring 116 117",
};

const LONG = {
	name: "Interkommunalt kompetansesenter for barnevernsfaglig rådgivning og familieveiledning, avdeling Gudbrandsdalen",
	tags: ["Timebestilling nødvendig for førstegangssamtale", "Tolk", "Rullestoltilpasset inngang", "Gratis for alle under 18 år"],
	about:
		"Senteret gir råd til foreldre, fosterforeldre og ansatte i skole og barnehage. Du trenger ingen henvisning, og du kan være anonym så lenge du vil. Taushetspliktbestemmelsene gjelder alle som jobber her, også tolker og vikarer.",
	address: "Kristoffer Brattbakkhaugens veg 1284 B, inngang fra parkeringsplassen bak idrettshallen, 2650 Østre Gausdal",
	email: "familieveiledning.interkommunaltkompetansesenter@gudbrandsdalen.example.no",
	hours: "Mandag, onsdag og fredag 08:00–15:30, tirsdag og torsdag 10:00–18:00, stengt i fellesferien",
	phone: "Ring +47 00 00 00 00, tast 3 for veiledning",
};

const CONTACTS = ["Ring 113", "Ring 112", "Ring 110"];

const BASE = { title: "Hjelp nær deg", areas: ["Hele landet"], contacts: CONTACTS };

export const DATA = {
	none: { ...BASE, contacts: [], services: [] },
	one: { ...BASE, contacts: ["Ring 113"], services: [SHORT] },
	// 40 items with a long one now and then, the way a real list looks.
	many: {
		...BASE,
		areas: Array.from({ length: 40 }, (_, i) => `Område ${i + 1}`),
		services: Array.from({ length: 40 }, (_, i) => (i % 7 === 3 ? LONG : { ...SHORT, name: `Legevakt ${i + 1}` })),
	},
	long: {
		title: "Hjelpetjenester for barn, unge og familier i Nord-Gudbrandsdal og Sør-Gudbrandsdal",
		areas: ["Lillehammer, Gausdal, Øyer, Ringebu, Sør-Fron, Nord-Fron, Sel, Vågå, Lom, Skjåk, Lesja og Dovre"],
		contacts: ["Ring 113 ved akutt fare for liv og helse", "Alarmtelefonen for barn og unge, 116 111", "Ring 110"],
		services: [LONG, LONG, LONG],
	},
	// Each field but the name is missing once, then all of them at once. Complete and
	// incomplete cards alternate, complete first, so from two columns up every
	// incomplete card has a complete neighbor on its row.
	missing: {
		...BASE,
		services: [
			SHORT,
			...["tags", "about", "address", "email", "hours", "phone"].flatMap((field) => [{ ...LONG, [field]: undefined }, SHORT]),
			{ name: "Fastlege" },
		],
	},
};
