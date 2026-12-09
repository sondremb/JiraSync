import { describe, expect, test } from "vitest";
import type { IsoDate } from "../../src/date-time/IsoWeek";
import {
	favouriteWeekday,
	formatDuration,
	fridayLine,
	hoursUnitLine,
	topIssueLine,
	wrappedCards,
	type StoryCard,
} from "../../src/wrapped/cards";
import {
	computeStats,
	type WrappedStats,
} from "../../src/wrapped/computeStats";
import { personaFor } from "../../src/wrapped/persona";

describe("personaFor", () => {
	test.each([
		[0, 0, 0, "Observatøren"],
		// Creates far more than assigned: a team lead
		[40, 15, 90, "Kapteinen"],
		// Creates a bit more: a designer
		[60, 40, 30, "Idémakeren"],
		// Assigned far more, few comments: a developer heads down
		[130, 300, 40, "Maskinen"],
		// Assigned far more, but comments a lot: a tech lead
		[120, 340, 80, "Allrounderen"],
		// Balanced
		[50, 60, 10, "Allrounderen"],
	])(
		"%i created, %i assigned, %i comments",
		(created, assigned, commentsWritten, name) => {
			expect(personaFor({ created, assigned, commentsWritten }).name).toBe(
				name,
			);
		},
	);
});

describe("formatDuration", () => {
	test.each([
		[20_000, "1 minutt"],
		[12 * 60_000, "12 minutter"],
		[90 * 60_000, "2 timer"],
		[47 * 3600_000, "47 timer"],
		[72 * 3600_000, "3 dager"],
	])("%i ms is %s", (milliseconds, expected) => {
		expect(formatDuration(milliseconds)).toBe(expected);
	});
});

describe("hoursUnitLine", () => {
	test("picks a unit by the hours, so colleagues get different ones", () => {
		const lines = [1440, 1441, 1442].map(hoursUnitLine);
		expect(new Set(lines).size).toBe(3);
		expect(lines[0]).toContain("60 døgn");
	});

	test("skips units the year doesn't fill twice", () => {
		// 30 hours: only Ringenes herre fits twice
		expect(hoursUnitLine(30)).toContain("2 ganger");
		expect(hoursUnitLine(10)).toBeNull();
	});
});

test.each([
	[1, "ekteskap"],
	[0.8, "Tre av fire"],
	[0.6, "halve året"],
	[0.45, "Omtrent hver 2. time"],
	[0.33, "Omtrent hver 3. time"],
	[0.1, "spredte deg"],
])("topIssueLine at %d", (share, expected) => {
	expect(topIssueLine(share)).toContain(expected);
});

/** Monday to Sunday, `days` days each at `averages` hours. */
const week = (averages: number[], days = 40) =>
	averages.map((average) => ({
		hours: average * (average > 0 ? days : 0),
		days: average > 0 ? days : 0,
	}));

describe("the week", () => {
	test("the favourite weekday has the highest average", () => {
		expect(favouriteWeekday(week([7.4, 7.9, 7.5, 7.5, 6.8, 0, 0]))).toBe(2);
	});

	test("a weekday logged on too few days has no average", () => {
		const weekdays = week([7.4, 7.5, 7.5, 7.5, 7, 0, 0]);
		weekdays[6] = { hours: 10, days: 1 };
		expect(favouriteWeekday(weekdays)).toBe(2);
	});

	test("a short Friday gets a line, an ordinary one doesn't", () => {
		expect(fridayLine(week([7.5, 7.5, 7.5, 7.5, 6.5, 0, 0]))).toBe(
			"Fredag: 6,5 timer i snitt. Vi skjønner.",
		);
		expect(fridayLine(week([7.5, 7.5, 7.5, 7.5, 7.4, 0, 0]))).toBeNull();
	});
});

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
const today = "2026-12-08" as IsoDate;
const ids = (stats: WrappedStats) =>
	wrappedCards(stats, today).map((card) => card.id);
const card = (stats: WrappedStats, id: string) =>
	wrappedCards(stats, today).find((c) => c.id === id) as StoryCard;

const issueHours = (key: string, hours: number, share: number) => ({
	key,
	summary: `Summary of ${key}`,
	hours,
	share,
});
const project = (key: string, share: number) => ({
	key,
	name: `Project ${key}`,
	hours: share * 1000,
	share,
});

describe("wrappedCards", () => {
	test("an empty year skips the cards with nothing to say", () => {
		expect(ids(emptyYear)).toEqual([
			"intro",
			"hours",
			"week",
			"persona",
			"done",
			"comments",
			"boomerang",
			"top-issue",
			"outro",
		]);
	});

	test("one project is a line on the hours card, two get a card", () => {
		const one = {
			...emptyYear,
			totalHours: 1000,
			daysLogged: 150,
			projects: [project("PASP", 1)],
		};
		expect(ids(one)).not.toContain("projects");
		expect(card(one, "hours").lines).toContain("Alt sammen i Project PASP.");

		const two = {
			...emptyYear,
			projects: [project("PASP", 0.8), project("SO", 0.2)],
		};
		expect(ids(two)).toContain("projects");
	});

	test("the countdown runs from number five to two, before Årets sak", () => {
		const stats = {
			...emptyYear,
			topIssues: [
				issueHours("PASP-1", 900, 0.6),
				issueHours("PASP-2", 100, 0.1),
				issueHours("PASP-3", 50, 0.05),
			],
		};
		const countdown = card(stats, "top-issues");
		expect(countdown.headline).toBe("Topp 3");
		expect(
			countdown.visual?.kind === "list" &&
				countdown.visual.rows.map((r) => r.rank),
		).toEqual(["#3", "#2"]);
		expect(ids(stats).indexOf("top-issues") + 1).toBe(
			ids(stats).indexOf("top-issue"),
		);
	});

	test("with only one issue, the countdown has nothing to count", () => {
		const stats = {
			...emptyYear,
			topIssues: [issueHours("PASP-1", 1300, 1)],
		};
		expect(card(stats, "top-issues").lines).toContain(
			"Det var bare én sak. Det har alltid bare vært én sak.",
		);
	});

	test("the after-hours card needs a weekend day or a late start", () => {
		const saturday = {
			...emptyYear,
			weekdays: emptyYear.weekdays.map((day, index) =>
				index === 5 ? { hours: 2, days: 1 } : day,
			),
		};
		expect(ids(saturday)).toContain("after-hours");
		const afternoon = {
			...emptyYear,
			latestStart: {
				time: "16:30",
				date: "2026-03-02" as IsoDate,
				issueKey: "PASP-1",
			},
		};
		expect(ids(afternoon)).not.toContain("after-hours");
	});

	test("dismissed issues are a line on the done card, which turns when they are many", () => {
		const lines = (doneCount: number, dismissedCount: number) =>
			card({ ...emptyYear, doneCount, dismissedCount }, "done").lines;
		expect(lines(55, 0)).toEqual(["Rett i mål, uten omveier."]);
		expect(lines(55, 3)).toContain("Pluss 3 saker lagt i skuffen.");
		expect(lines(9, 1)).toContain("Pluss 1 sak lagt i skuffen.");
		expect(lines(9, 7)).toContain(
			"Pluss 7 saker lagt i skuffen. Backloggen takker for ryddingen.",
		);
	});

	test("a slow fastest finish is no boast", () => {
		const fastest = (days: number) =>
			card(
				{
					...emptyYear,
					doneCount: 3,
					fastestDone: {
						key: "PASP-1",
						summary: "",
						milliseconds: days * 24 * 3600_000,
					},
				},
				"done",
			).lines;
		expect(fastest(2)).toContain("Effektivt.");
		expect(fastest(118)).toEqual(["Gode ting tar tid."]);
	});

	test("the outro says when the stats were made", () => {
		const outro = wrappedCards(emptyYear, today).at(-1);
		expect(outro?.kind === "outro" && outro.asOf).toBe("Per 8. desember 2026");
	});
});
