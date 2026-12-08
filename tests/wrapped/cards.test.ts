import { describe, expect, test } from "vitest";
import type { IsoDate } from "../../src/date-time/IsoWeek";
import {
	backlogLine,
	formatDuration,
	wrappedCards,
} from "../../src/wrapped/cards";
import { computeStats } from "../../src/wrapped/computeStats";

describe("backlogLine", () => {
	test.each([
		[0, 0, "respektfull avstand"],
		[0, 142, "Null opprettet, 142 tildelt"],
		[5, 0, "Ren produktledelse"],
		[3, 142, "funnet favoritten sin"],
		[30, 4, "Idémaskin"],
		[10, 12, "i balanse"],
	])("%i created, %i assigned", (created, assigned, expected) => {
		expect(backlogLine(created, assigned)).toContain(expected);
	});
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

describe("wrappedCards", () => {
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

	test("an empty year still gets all ten cards", () => {
		const cards = wrappedCards(emptyYear, "2026-12-08" as IsoDate);
		expect(cards.map((card) => card.id)).toEqual([
			"intro",
			"hours",
			"top-issue",
			"top-project",
			"rhythm",
			"backlog",
			"done",
			"comments",
			"boomerang",
			"outro",
		]);
	});

	test("the outro says when the stats were made", () => {
		const outro = wrappedCards(emptyYear, "2026-12-08" as IsoDate).at(-1);
		expect(outro?.kind === "outro" && outro.asOf).toBe("Per 8. desember 2026");
	});
});
