import { describe, expect, test } from "vitest";
import { computeStats } from "../../src/wrapped/computeStats";
import type {
	RawChange,
	RawComment,
	RawIssue,
	RawWorklog,
	WrappedRaw,
} from "../../src/wrapped/raw";

const me = "me";
const colleague = "colleague";

const issue = (
	id: string,
	key: string,
	comments: RawComment[] = [],
): RawIssue => ({
	id,
	key,
	summary: `Summary of ${key}`,
	projectKey: key.split("-")[0],
	projectName: `Project ${key.split("-")[0]}`,
	comments,
});

/** Started at `localTime` in Norway; winter time (UTC+1) unless `utcOffset` says otherwise. */
const worklog = (
	issueId: string,
	date: string,
	hours: number,
	{
		author = me,
		localTime = "09:00",
		utcOffset = "+01:00",
	}: { author?: string; localTime?: string; utcOffset?: string } = {},
): RawWorklog => ({
	issueId,
	authorAccountId: author,
	started: new Date(`${date}T${localTime}:00${utcOffset}`).toISOString(),
	seconds: hours * 3600,
});

const statuses: WrappedRaw["statuses"] = [
	{ id: "1", category: "new" },
	{ id: "3", category: "indeterminate" },
	{ id: "4", category: "indeterminate" },
	{ id: "10", category: "done" },
];
const toDo = "1";
const inProgress = "3";
const inReview = "4";
const done = "10";

const change = (
	issueId: string,
	at: string,
	fromStatus: string,
	toStatus: string,
	author = me,
): RawChange => ({
	issueId,
	authorAccountId: author,
	created: new Date(at).toISOString(),
	fromStatus,
	toStatus,
});

const comment = (author: string, at: string): RawComment => ({
	authorAccountId: author,
	created: new Date(at).toISOString(),
});

const raw = (overrides: Partial<WrappedRaw>): WrappedRaw => ({
	year: 2026,
	issues: [
		issue("1", "PASX-1"),
		issue("2", "PASX-2"),
		issue("3", "PASP-3"),
		issue("4", "SO-4"),
	],
	worklogs: [],
	changelogs: [],
	statuses,
	createdCount: 0,
	assignedCount: 0,
	...overrides,
});

const stats = (overrides: Partial<WrappedRaw>) =>
	computeStats(raw(overrides), 2026, me);

describe("worklogs", () => {
	test("only my own worklogs count on a shared issue", () => {
		const result = stats({
			worklogs: [
				worklog("1", "2026-03-02", 4),
				worklog("1", "2026-03-02", 6, { author: colleague }),
				worklog("2", "2026-03-03", 3, { author: colleague }),
			],
		});
		expect(result.totalHours).toBe(4);
		expect(result.topIssue).toEqual({
			key: "PASX-1",
			summary: "Summary of PASX-1",
			hours: 4,
		});
		expect(result.daysLogged).toBe(1);
	});

	test("the year starts and ends at midnight in Norway", () => {
		const result = stats({
			worklogs: [
				// 31 Dec 2025 23:30 in Norway: last year
				worklog("1", "2025-12-31", 1, { localTime: "23:30" }),
				// 1 Jan 2026 00:30 in Norway, still 2025 in UTC: this year
				worklog("1", "2026-01-01", 2, { localTime: "00:30" }),
				worklog("1", "2026-12-31", 4, { localTime: "23:30" }),
				// 1 Jan 2027 in Norway, still 2026 in UTC: next year
				worklog("1", "2027-01-01", 8, { localTime: "00:30" }),
			],
		});
		expect(result.totalHours).toBe(6);
		expect(result.daysLogged).toBe(2);
	});

	test("the busiest week can span two months, each with fewer hours", () => {
		const result = stats({
			worklogs: [
				// Week 27: Monday 29 June to Sunday 5 July, 50 hours
				...["2026-06-29", "2026-06-30"].map((d) =>
					worklog("1", d, 10, { utcOffset: "+02:00" }),
				),
				...["2026-07-01", "2026-07-02", "2026-07-03"].map((d) =>
					worklog("1", d, 10, { utcOffset: "+02:00" }),
				),
				// Two quieter weeks in June make June the busiest month
				...["2026-06-08", "2026-06-09", "2026-06-10", "2026-06-11"].map((d) =>
					worklog("2", d, 7.5, { utcOffset: "+02:00" }),
				),
				...["2026-06-15", "2026-06-16"].map((d) =>
					worklog("2", d, 7.5, { utcOffset: "+02:00" }),
				),
			],
		});
		expect(result.busiestWeek).toEqual({ week: "2026-W27", hours: 50 });
		expect(result.busiestMonth).toEqual({ month: "2026-06", hours: 65 });
	});

	test("favourite weekday, weekend days and the latest start", () => {
		const result = stats({
			worklogs: [
				worklog("1", "2026-03-02", 7.5), // Monday
				worklog("1", "2026-03-03", 3), // Tuesday
				worklog("1", "2026-03-03", 3, { localTime: "22:15" }),
				worklog("2", "2026-03-07", 1), // Saturday
				worklog("2", "2026-03-07", 1),
				worklog("2", "2026-03-14", 1), // Saturday
				worklog("2", "2026-03-15", 1), // Sunday
				// 01:30 counts as later than 22:15
				worklog("3", "2026-03-10", 0.5, { localTime: "01:30" }),
			],
		});
		expect(result.favouriteWeekday).toEqual({ weekday: 1, hours: 7.5 });
		expect(result.saturdays).toBe(2);
		expect(result.sundays).toBe(1);
		expect(result.latestStart).toEqual({
			time: "01:30",
			date: "2026-03-10",
			issueKey: "PASP-3",
		});
	});

	test("ties on the top issue and project go to the lowest key", () => {
		const result = stats({
			worklogs: [
				worklog("4", "2026-03-02", 5), // SO-4
				worklog("2", "2026-03-02", 5), // PASX-2
				worklog("3", "2026-03-03", 5), // PASP-3
			],
		});
		expect(result.topIssue?.key).toBe("PASP-3");
		// PASX has PASX-2's 5 hours, tied with PASP and SO
		expect(result.topProject).toEqual({
			key: "PASP",
			name: "Project PASP",
			hours: 5,
			share: 1 / 3,
		});
		expect(result.projectCount).toBe(3);
	});

	test("issue keys tie in natural order", () => {
		const result = stats({
			issues: [issue("9", "PASX-9"), issue("10", "PASX-10")],
			worklogs: [worklog("10", "2026-03-02", 2), worklog("9", "2026-03-02", 2)],
		});
		expect(result.topIssue?.key).toBe("PASX-9");
	});

	test("an empty year has no highlights", () => {
		const result = stats({});
		expect(result.totalHours).toBe(0);
		expect(result.topIssue).toBeNull();
		expect(result.topProject).toBeNull();
		expect(result.busiestWeek).toBeNull();
		expect(result.latestStart).toBeNull();
		expect(result.fastestDone).toBeNull();
		expect(result.mostDiscussed).toBeNull();
		expect(result.boomerang).toBeNull();
	});
});

describe("status changes", () => {
	test("an issue reopened several times is the boomerang", () => {
		const result = stats({
			changelogs: [
				change("1", "2026-02-01T10:00Z", inProgress, done),
				change("1", "2026-02-02T10:00Z", done, toDo, colleague),
				change("1", "2026-02-03T10:00Z", toDo, done),
				change("1", "2026-02-04T10:00Z", done, inProgress, colleague),
				change("1", "2026-02-05T10:00Z", inProgress, done),
				change("1", "2026-02-06T10:00Z", done, inProgress),
				change("2", "2026-02-01T10:00Z", inProgress, done),
				change("2", "2026-02-02T10:00Z", done, toDo),
				// Reopened last year: doesn't count
				change("2", "2025-06-01T10:00Z", done, toDo),
				change("2", "2025-06-02T10:00Z", done, toDo),
			],
		});
		expect(result.boomerang).toEqual({
			key: "PASX-1",
			summary: "Summary of PASX-1",
			reopened: 3,
		});
	});

	test("moving between two Done statuses is not a reopen", () => {
		const result = stats({
			statuses: [...statuses, { id: "11", category: "done" }],
			changelogs: [change("1", "2026-02-01T10:00Z", done, "11")],
		});
		expect(result.boomerang).toBeNull();
		expect(result.doneCount).toBe(0);
	});

	test("done counts issues I moved to Done this year, once each", () => {
		const result = stats({
			changelogs: [
				change("1", "2026-02-01T10:00Z", inProgress, done),
				change("1", "2026-02-02T10:00Z", done, inProgress),
				change("1", "2026-02-03T10:00Z", inProgress, done),
				// Moved to Done by a colleague
				change("2", "2026-02-01T10:00Z", inProgress, done, colleague),
				// Moved to Done last year
				change("3", "2025-12-31T22:00Z", inProgress, done),
				change("4", "2026-04-01T10:00Z", toDo, done),
			],
		});
		expect(result.doneCount).toBe(2);
	});

	test("fastest done runs from first In Progress to my last Done, round trips included", () => {
		const result = stats({
			changelogs: [
				// PASX-1: in progress 1 Feb 10:00, done, reopened, done again 3 Feb 10:00: 48 hours
				change("1", "2026-02-01T09:00Z", toDo, inProgress, colleague),
				change("1", "2026-02-01T09:30Z", inProgress, inReview),
				change("1", "2026-02-01T10:00Z", inReview, done),
				change("1", "2026-02-02T10:00Z", done, inProgress, colleague),
				change("1", "2026-02-03T09:00Z", inProgress, done),
				// PASX-2: 3 days
				change("2", "2026-03-01T09:00Z", toDo, inProgress),
				change("2", "2026-03-04T09:00Z", inProgress, done),
				// PASP-3: straight from To Do to Done, no In Progress to time
				change("3", "2026-03-01T09:00Z", toDo, done),
			],
		});
		expect(result.fastestDone).toEqual({
			key: "PASX-1",
			summary: "Summary of PASX-1",
			milliseconds: 48 * 3600_000,
		});
		expect(result.doneCount).toBe(3);
	});

	test("changelogs out of order are read in time order", () => {
		const result = stats({
			changelogs: [
				change("1", "2026-02-01T12:00Z", inProgress, done),
				change("1", "2026-02-01T10:00Z", toDo, inProgress),
			],
		});
		expect(result.fastestDone?.milliseconds).toBe(2 * 3600_000);
	});
});

describe("comments", () => {
	test("counts my comments this year, and the issue with the most comments this year", () => {
		const result = stats({
			issues: [
				issue("1", "PASX-1", [
					comment(me, "2026-03-01T10:00Z"),
					comment(colleague, "2026-03-01T11:00Z"),
					comment(me, "2025-11-01T10:00Z"),
				]),
				issue("2", "PASX-2", [
					comment(colleague, "2026-03-01T10:00Z"),
					comment(colleague, "2025-03-01T10:00Z"),
					comment(colleague, "2025-03-02T10:00Z"),
					comment(colleague, "2025-03-03T10:00Z"),
				]),
				issue("3", "PASP-3", [comment(me, "2026-05-01T10:00Z")]),
			],
		});
		expect(result.commentsWritten).toBe(2);
		expect(result.mostDiscussed).toEqual({
			key: "PASX-1",
			summary: "Summary of PASX-1",
			comments: 2,
		});
	});
});

test("created and assigned come straight from the counts", () => {
	const result = stats({ createdCount: 3, assignedCount: 142 });
	expect(result.created).toBe(3);
	expect(result.assigned).toBe(142);
});
