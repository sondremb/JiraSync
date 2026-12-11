import type { JiraIssueKey } from "../../src/data/issue";
import { describe, expect, test } from "vitest";
import { Hours } from "../../src/date-time/Hours";
import type { IsoDate, IsoWeek } from "../../src/date-time/IsoWeek";
import {
	formatDuration,
	fridayLine,
	heatLevel,
	hoursUnitLine,
	topIssueLine,
	wrappedCards,
	yearHeatmap,
	type StoryCard,
} from "../../src/wrapped/cards";
import {
	computeStats,
	type WrappedStats,
} from "../../src/wrapped/computeStats";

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
		const lines = [1440, 1441, 1442].map((hours) =>
			hoursUnitLine(Hours.of(hours)),
		);
		expect(new Set(lines).size).toBe(3);
		expect(lines[0]).toContain("60 døgn");
	});

	test("skips units the year doesn't fill twice", () => {
		// 16 hours: only Oslo–Bergen fits twice
		expect(hoursUnitLine(Hours.of(16))).toContain(
			"Oslo–Bergen med toget 2 ganger",
		);
		expect(hoursUnitLine(Hours.of(10))).toBeNull();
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
		hours: Hours.of(average * (average > 0 ? days : 0)),
		days: average > 0 ? days : 0,
	}));

test("a short Friday gets a line, an ordinary one doesn't", () => {
	expect(fridayLine(week([7.5, 7.5, 7.5, 7.5, 6.5, 0, 0]))).toBe(
		"Fredag: 6,5 timer i snitt. Vi skjønner.",
	);
	expect(fridayLine(week([7.5, 7.5, 7.5, 7.5, 7.4, 0, 0]))).toBeNull();
	// A weekday logged on too few days has no average
	const rare = week([7.5, 7.5, 7.5, 7.5, 0, 0, 0]);
	rare[4] = { hours: Hours.of(2), days: 1 };
	expect(fridayLine(rare)).toBeNull();
});

describe("the year heatmap", () => {
	test.each([
		[0, 0],
		[2, 1],
		[5, 2],
		[7.5, 3],
		[9, 3],
		[10, 4],
	])("%d hours is level %d", (hours, level) => {
		expect(heatLevel(Hours.of(hours))).toBe(level);
	});

	const heatmap = (generatedOn: string) =>
		yearHeatmap(
			{
				year: 2026,
				dailyHours: [
					{ date: "2026-01-01" as IsoDate, hours: Hours.of(7.5) },
					{ date: "2026-05-12" as IsoDate, hours: Hours.of(11) },
				],
				busiestWeek: { week: "2026-W20" as IsoWeek, hours: Hours.of(50) },
			},
			generatedOn as IsoDate,
		);

	test("runs Monday to Sunday from the week of 1 January to the week of 31 December", () => {
		const weeks = heatmap("2026-12-31");
		// 1 January 2026 is a Thursday, 31 December too
		expect(weeks).toHaveLength(53);
		expect(weeks[0].days).toEqual([null, null, null, 3, 0, 0, 0]);
		expect(weeks[52].days).toEqual([0, 0, 0, 0, null, null, null]);
	});

	test("marks the busiest week and the weeks months start in", () => {
		const weeks = heatmap("2026-12-31");
		expect(weeks.filter((week) => week.busiest)).toEqual([
			{ month: undefined, busiest: true, days: [0, 4, 0, 0, 0, 0, 0] },
		]);
		expect(weeks.map((week) => week.month).filter(Boolean)).toEqual([
			"jan",
			"feb",
			"mar",
			"apr",
			"mai",
			"jun",
			"jul",
			"aug",
			"sep",
			"okt",
			"nov",
			"des",
		]);
	});

	test("leaves the days after the stats were generated blank", () => {
		const weeks = heatmap("2026-12-09");
		// Week 50: Monday 7 to Sunday 13 December
		expect(weeks[49].days).toEqual([0, 0, 0, null, null, null, null]);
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
	key: key as JiraIssueKey,
	summary: `Summary of ${key}`,
	hours: Hours.of(hours),
	share,
});
const project = (key: string, share: number) => ({
	key,
	name: `Project ${key}`,
	hours: Hours.of(share * 1000),
	share,
});

describe("wrappedCards", () => {
	test("an empty year skips the cards with nothing to say", () => {
		expect(ids(emptyYear)).toEqual([
			"intro",
			"hours",
			"done",
			"comments",
			"top-issue",
			"persona",
			"outro",
		]);
	});

	test("one project is a line on the hours card, two get a card", () => {
		const one = {
			...emptyYear,
			totalHours: Hours.of(1000),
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
				index === 5 ? { hours: Hours.of(2), days: 1 } : day,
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
				issueKey: "PASP-1" as JiraIssueKey,
			},
		});
		expect(ids(logged("16:30", "2026-03-02", "2026-03-02"))).not.toContain(
			"after-hours",
		);
		expect(
			card(logged("23:14", "2026-03-08", "2026-03-03"), "after-hours").lines,
		).toEqual([
			"Kl. 23:14 førte du timene for 3. mars. Det kunne visst ikke vente til i morgen.",
		]);
		// After midnight on Wednesday is still Tuesday evening
		expect(
			card(logged("01:30", "2026-03-04", "2026-03-03"), "after-hours").lines[0],
		).toContain("Enten jobbet du sent");
	});

	test("the hours card notes a long day and a tiny worklog", () => {
		const notes = (dayHours: number, minutes: number) =>
			card(
				{
					...emptyYear,
					totalHours: Hours.of(1000),
					daysLogged: 150,
					longestDay: {
						date: "2026-03-14" as IsoDate,
						hours: Hours.of(dayHours),
					},
					smallestWorklog: {
						key: "PASP-1" as JiraIssueKey,
						summary: "",
						minutes,
					},
				},
				"hours",
			).notes;
		expect(notes(10.5, 15)).toEqual([
			{
				label: "Minste føring",
				text: "15 minutter på PASP-1. Hvert minutt teller.",
			},
			{
				label: "Lengste dag",
				text: "14. mars, 10,5 timer. Ble det overtidsmat?",
			},
		]);
		expect(notes(9.5, 60)).toEqual([
			{ label: "Lengste dag", text: "14. mars, 9,5 timer." },
		]);
		expect(notes(9, 60)).toEqual([]);
	});

	test("the logging card needs a Monday habit or a late worklog", () => {
		expect(ids(emptyYear)).not.toContain("logging");
		const monday = card({ ...emptyYear, mondayMorningShare: 0.31 }, "logging");
		expect(monday.headline).toBe("31 %");
		expect(monday.caption).toBe("av timene dine ble ført mandag morgen");
		const late = card(
			{
				...emptyYear,
				hindsight: {
					workedOn: "2026-03-14" as IsoDate,
					loggedOn: "2026-04-02" as IsoDate,
					days: 19,
					issueKey: "PASP-1" as JiraIssueKey,
				},
			},
			"logging",
		);
		expect(late.lines).toEqual([
			"Timene for 14. mars kom inn 2. april, 19 dager senere. For en hukommelse.",
		]);
		expect(
			ids({
				...emptyYear,
				hindsight: {
					workedOn: "2026-03-14" as IsoDate,
					loggedOn: "2026-03-16" as IsoDate,
					days: 2,
					issueKey: "PASP-1" as JiraIssueKey,
				},
			}),
		).not.toContain("logging");
	});

	test("the long haul needs months, cardio a move", () => {
		const haul = (days: number) => ({
			...emptyYear,
			longHaul: {
				key: "PASP-1" as JiraIssueKey,
				summary: "",
				before: "2026-02-03" as IsoDate,
				after: "2026-07-01" as IsoDate,
				days,
			},
		});
		expect(card(haul(148), "long-haul").lines[0]).toBe(
			"Etter 3. februar ble det stille. 148 dager senere, 1. juli, var dere sammen igjen.",
		);
		expect(ids(haul(30))).not.toContain("long-haul");
		expect(ids(emptyYear)).not.toContain("cardio");
		expect(
			card(
				{
					...emptyYear,
					cardio: {
						moves: 340,
						mostMoved: { key: "PASP-1" as JiraIssueKey, summary: "", moves: 9 },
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
						key: "PASP-1" as JiraIssueKey,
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

	test("the outro leaves out the tiles of cards the year skipped", () => {
		const labels = (stats: WrappedStats) => {
			const outro = wrappedCards(stats, today).at(-1);
			return outro?.kind === "outro" ? outro.facts.map((f) => f.label) : [];
		};
		expect(labels(emptyYear)).not.toContain("Toppuke");
		expect(labels(emptyYear)).not.toContain("Jira-cardio");

		const busy = {
			...emptyYear,
			busiestWeek: { week: "2026-W37" as IsoWeek, hours: Hours.of(50) },
			cardio: { moves: 12, mostMoved: null },
		};
		const outro = wrappedCards(busy, today).at(-1);
		expect(outro?.kind === "outro" && outro.facts).toEqual(
			expect.arrayContaining([
				{ label: "Toppuke", value: "Uke 37" },
				{ label: "Jira-cardio", value: "12" },
			]),
		);
	});
});
