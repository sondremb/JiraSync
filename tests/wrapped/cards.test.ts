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
		// 16 hours: only Oslo–Bergen fits twice
		expect(hoursUnitLine(16)).toContain("Oslo–Bergen med toget 2 ganger");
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
		weekdays[0] = { hours: 10, days: 1 };
		expect(favouriteWeekday(weekdays)).toBe(2);
	});

	test("the weekend is never the favourite, and has no bars", () => {
		const weekdays = week([7.4, 7.5, 7.5, 7.5, 7, 9, 9]);
		expect(favouriteWeekday(weekdays)).toBe(2);
		const bars = card({ ...emptyYear, weekdays }, "week").visual;
		expect(bars?.kind === "bars" && bars.bars.map((b) => b.label)).toEqual([
			"Ma",
			"Ti",
			"On",
			"To",
			"Fr",
		]);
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

	test("the after-hours card needs a weekend day or a late logging", () => {
		const saturday = {
			...emptyYear,
			weekdays: emptyYear.weekdays.map((day, index) =>
				index === 5 ? { hours: 2, days: 1 } : day,
			),
		};
		expect(ids(saturday)).toContain("after-hours");
		expect(card(saturday, "after-hours").lines).toEqual([
			"2 timer i helgene. Vi sier ingenting.",
		]);
		const logged = (time: string, loggedOn: string, workedOn: string) => ({
			...emptyYear,
			latestLogging: {
				time,
				loggedOn: loggedOn as IsoDate,
				workedOn: workedOn as IsoDate,
				issueKey: "PASP-1",
			},
		});
		expect(ids(logged("16:30", "2026-03-02", "2026-03-02"))).not.toContain(
			"after-hours",
		);
		expect(
			card(logged("23:14", "2026-03-08", "2026-03-03"), "after-hours").lines,
		).toEqual([
			"Kl. 23:14 en søndag førte du timene for 3. mars. Det kunne visst ikke vente til i morgen.",
		]);
		// After midnight on Wednesday is still Tuesday evening
		expect(
			card(logged("01:30", "2026-03-04", "2026-03-03"), "after-hours").lines[0],
		).toContain("Enten jobbet du sent");
	});

	test("the hours card mentions a long day and a tiny worklog", () => {
		const lines = (dayHours: number, minutes: number) =>
			card(
				{
					...emptyYear,
					totalHours: 1000,
					daysLogged: 150,
					longestDay: { date: "2026-03-14" as IsoDate, hours: dayHours },
					smallestWorklog: { key: "PASP-1", summary: "", minutes },
				},
				"hours",
			).lines;
		expect(lines(11.5, 15)).toEqual(
			expect.arrayContaining([
				"Lengste dag: 11,5 timer, 14. mars.",
				"Minste føring: 15 minutter på PASP-1. Hvert minutt teller.",
			]),
		);
		expect(lines(9, 60).join()).not.toMatch(/Lengste|Minste/);
	});

	test("the logging card needs a Monday habit, a month start or a late worklog", () => {
		expect(ids(emptyYear)).not.toContain("logging");
		const monday = card({ ...emptyYear, mondayMorningShare: 0.31 }, "logging");
		expect(monday.headline).toBe("31 %");
		expect(monday.caption).toBe("av timene dine ble ført mandag morgen");
		const late = card(
			{
				...emptyYear,
				monthStartCatchUps: 3,
				hindsight: {
					workedOn: "2026-03-14" as IsoDate,
					loggedOn: "2026-04-02" as IsoDate,
					days: 19,
					issueKey: "PASP-1",
				},
			},
			"logging",
		);
		expect(late.lines).toEqual([
			"3 måneder ble gjort ferdig om morgenen den første. Like før noen skulle se på tallene.",
			"Timene for 14. mars kom inn 2. april, 19 dager senere. For en hukommelse.",
		]);
		expect(
			ids({
				...emptyYear,
				hindsight: {
					workedOn: "2026-03-14" as IsoDate,
					loggedOn: "2026-03-16" as IsoDate,
					days: 2,
					issueKey: "PASP-1",
				},
			}),
		).not.toContain("logging");
	});

	test("the long haul needs months, cardio a move", () => {
		const haul = (days: number) => ({
			...emptyYear,
			longHaul: {
				key: "PASP-1",
				summary: "",
				first: "2026-02-02" as IsoDate,
				last: "2026-11-13" as IsoDate,
				days,
			},
		});
		expect(card(haul(284), "long-haul").lines[0]).toBe(
			"Første time 2. februar, siste 13. november. 284 dager sammen.",
		);
		expect(ids(haul(30))).not.toContain("long-haul");
		expect(ids(emptyYear)).not.toContain("cardio");
		expect(
			card(
				{
					...emptyYear,
					cardio: {
						moves: 340,
						mostMoved: { key: "PASP-1", summary: "", moves: 9 },
					},
				},
				"cardio",
			).headline,
		).toBe("340");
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
