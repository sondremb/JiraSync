import type { JiraIssueKey } from "../../src/data/issue";
import { describe, expect, test } from "vitest";
import { Hours } from "../../src/date-time/Hours";
import type { IsoDate } from "../../src/date-time/IsoWeek";
import { wrappedCards, type StoryCard } from "../../src/wrapped/cards";
import {
	computeStats,
	type WrappedStats,
} from "../../src/wrapped/computeStats";
import { personaFor } from "../../src/wrapped/persona";

const emptyYear = computeStats(
	{
		year: 2026,
		issues: [],
		worklogs: [],
		changelogs: [],
		statuses: [],
		createdCount: 0,
		assignedCount: 0,
	},
	2026,
	"me",
);

/**
 * An invented, unremarkable year: 200 days logged, 30 issues created, 100
 * assigned and 40 comments. Each test adds the one habit it is about.
 */
const ordinary: WrappedStats = {
	...emptyYear,
	daysLogged: 200,
	created: 30,
	assigned: 100,
	commentsWritten: 40,
	doneCount: 40,
	cardio: { moves: 200, mostMoved: null },
};

const away = (comments: number) => ({
	comments,
	issues: comments,
	projects: [],
});
/** Saturdays and Sundays with hours, the rest of the week empty. */
const weekends = (days: number) => [
	...ordinary.weekdays.slice(0, 5),
	{ hours: Hours.of(days * 4), days: Math.ceil(days / 2) },
	{ hours: Hours.of(days * 4), days: Math.floor(days / 2) },
];
const lateAt = (time: string) => ({
	time,
	loggedOn: "2026-03-04" as IsoDate,
	workedOn: "2026-03-04" as IsoDate,
	issueKey: "PASP-1" as JiraIssueKey,
});
const names = (stats: WrappedStats) => {
	const persona = personaFor(stats);
	return [persona.name, ...persona.traits.map((trait) => trait.name)];
};

describe("personaFor", () => {
	test.each<[string, Partial<WrappedStats>, string]>([
		[
			"nothing created or assigned",
			{ created: 0, assigned: 0 },
			"Observatøren",
		],
		[
			"creates far more than assigned",
			{ created: 40, assigned: 15 },
			"Kapteinen",
		],
		[
			"comments a lot outside their projects",
			{ commentsWritten: 50, awayGame: away(20) },
			"Diplomaten",
		],
		[
			"moves the whole board",
			{ doneCount: 5, cardio: { moves: 600, mostMoved: null } },
			"Dirigenten",
		],
		["comments every day", { commentsWritten: 150 }, "Debattanten"],
		[
			"logs on Monday mornings",
			{ mondayMorningShare: 0.6 },
			"Mandagsmagikeren",
		],
		["works weekends", { weekdays: weekends(10) }, "Helgekrigeren"],
		[
			"creates a bit more than assigned",
			{ created: 60, assigned: 40 },
			"Idémakeren",
		],
		["takes on lots of issues", { assigned: 400 }, "Maskinen"],
		["has no habit that stands out", {}, "Allrounderen"],
	])("%s: %s", (_, habit, name) => {
		expect(personaFor({ ...ordinary, ...habit }).name).toBe(name);
	});

	test.each<[string, Partial<WrappedStats>]>([
		["too few created to be a captain", { created: 4, assigned: 1 }],
		[
			"too few away comments for a diplomat",
			{ commentsWritten: 10, awayGame: away(5) },
		],
		[
			"too few moves to conduct, with nothing done",
			{ doneCount: 0, cardio: { moves: 60, mostMoved: null } },
		],
		[
			"too few days logged for a rate",
			{ daysLogged: 10, assigned: 100, commentsWritten: 40 },
		],
		["Monday mornings, but under half", { mondayMorningShare: 0.45 }],
	])("small numbers don't make a persona: %s", (_, habit) => {
		expect(personaFor({ ...ordinary, ...habit }).name).toBe("Allrounderen");
	});

	test("the first persona in priority order wins, the others are traits", () => {
		const captainAndConductor = {
			...ordinary,
			created: 40,
			assigned: 15,
			doneCount: 3,
			cardio: { moves: 400, mostMoved: null },
		};
		expect(names(captainAndConductor)).toEqual(["Kapteinen", "Dirigenten"]);
	});

	test("a single moment is a trait, never the persona", () => {
		const stats = {
			...ordinary,
			assigned: 400,
			latestLogging: lateAt("23:33"),
			longHaul: {
				key: "PASP-2" as JiraIssueKey,
				summary: "Summary",
				before: "2026-02-01" as IsoDate,
				after: "2026-06-01" as IsoDate,
				days: 120,
			},
		};
		expect(names(stats)).toEqual(["Maskinen", "Nattugla", "Langdistansen"]);
		expect(names({ ...ordinary, latestLogging: lateAt("00:49") })).toEqual([
			"Allrounderen",
			"Nattugla",
		]);
		expect(names({ ...ordinary, latestLogging: lateAt("22:30") })).toEqual([
			"Allrounderen",
		]);
	});

	test("the evidence shows the numbers behind the persona", () => {
		expect(personaFor({ ...ordinary, assigned: 400 }).evidence).toBe(
			"400 saker tildelt, 2 per arbeidsdag",
		);
		expect(
			personaFor({ ...ordinary, commentsWritten: 50, awayGame: away(20) })
				.evidence,
		).toBe("40 % av kommentarene dine var på bortebane");
	});
});

test("the persona card lists at most three other traits", () => {
	const stats: WrappedStats = {
		...ordinary,
		created: 40,
		assigned: 15,
		commentsWritten: 150,
		mondayMorningShare: 0.6,
		weekdays: weekends(10),
		latestLogging: lateAt("23:33"),
	};
	const card = wrappedCards(stats, "2026-12-08" as IsoDate).find(
		(c) => c.id === "persona",
	) as StoryCard;
	expect(card.headline).toBe("Kapteinen");
	expect(card.theme).toBe("ember");
	expect(card.notes?.map((note) => note.label)).toEqual([
		"🎙️ Debattanten",
		"🪄 Mandagsmagikeren",
		"⚔️ Helgekrigeren",
	]);
});
