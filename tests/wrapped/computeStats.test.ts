import type { JiraIssueKey } from "../../src/data/issue";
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
	{
		assignee = me,
		commentTotal = comments.length,
		resolutionCause = null,
	}: {
		assignee?: string | null;
		commentTotal?: number;
		resolutionCause?: string | null;
	} = {},
): RawIssue => ({
	id,
	key: key as JiraIssueKey,
	summary: `Summary of ${key}`,
	projectKey: key.split("-")[0],
	projectName: `Project ${key.split("-")[0]}`,
	assigneeAccountId: assignee,
	resolutionCause,
	comments,
	commentTotal,
});

/**
 * Started at `localTime` in Norway; winter time (UTC+1) unless `utcOffset`
 * says otherwise. Logged when it started, unless `loggedAt` (local time, as
 * "2026-03-09T08:30") says otherwise.
 */
const worklog = (
	issueId: string,
	date: string,
	hours: number,
	{
		author = me,
		localTime = "09:00",
		utcOffset = "+01:00",
		loggedAt,
	}: {
		author?: string;
		localTime?: string;
		utcOffset?: string;
		loggedAt?: string;
	} = {},
): RawWorklog => {
	const started = new Date(`${date}T${localTime}:00${utcOffset}`).toISOString();
	const created = loggedAt
		? new Date(`${loggedAt}:00${utcOffset}`).toISOString()
		: started;
	return {
		issueId,
		authorAccountId: author,
		started,
		seconds: Math.round(hours * 3600),
		created,
		updated: created,
	};
};

const statuses: WrappedRaw["statuses"] = [
	{ id: "1", name: "To Do", category: "new" },
	{ id: "3", name: "In Progress", category: "indeterminate" },
	{ id: "4", name: "In Review", category: "indeterminate" },
	{ id: "10", name: "Done", category: "done" },
	{ id: "12", name: "Canceled", category: "done" },
];
const toDo = "1";
const inProgress = "3";
const inReview = "4";
const done = "10";
const canceled = "12";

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
		expect(result.topIssues).toEqual([
			{ key: "PASX-1", summary: "Summary of PASX-1", hours: 4, share: 1 },
		]);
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

	test("hours per day and per weekday", () => {
		const result = stats({
			worklogs: [
				worklog("1", "2026-03-02", 7.5), // Monday
				worklog("1", "2026-03-03", 3), // Tuesday
				worklog("1", "2026-03-03", 3, { localTime: "22:15" }),
				worklog("2", "2026-03-07", 1), // Saturday
				worklog("2", "2026-03-07", 1),
				worklog("2", "2026-03-14", 1), // Saturday
				worklog("2", "2026-03-15", 1), // Sunday
				worklog("3", "2026-03-10", 0.5, { localTime: "01:30" }),
			],
		});
		expect(result.dailyHours).toEqual([
			{ date: "2026-03-02", hours: 7.5 },
			{ date: "2026-03-03", hours: 6 },
			{ date: "2026-03-07", hours: 2 },
			{ date: "2026-03-10", hours: 0.5 },
			{ date: "2026-03-14", hours: 1 },
			{ date: "2026-03-15", hours: 1 },
		]);
		expect(result.weekdays).toEqual([
			{ hours: 7.5, days: 1 },
			{ hours: 6.5, days: 2 },
			{ hours: 0, days: 0 },
			{ hours: 0, days: 0 },
			{ hours: 0, days: 0 },
			{ hours: 3, days: 2 },
			{ hours: 1, days: 1 },
		]);
	});

	test("the longest day and the smallest worklog", () => {
		const result = stats({
			worklogs: [
				worklog("1", "2026-03-02", 7.5),
				worklog("1", "2026-03-03", 6),
				worklog("2", "2026-03-03", 4),
				worklog("3", "2026-03-04", 0.25),
				worklog("4", "2026-03-05", 0.25),
			],
		});
		expect(result.longestDay).toEqual({ date: "2026-03-03", hours: 10 });
		// Ties go to the earliest
		expect(result.smallestWorklog).toEqual({
			key: "PASP-3",
			summary: "Summary of PASP-3",
			minutes: 15,
		});
	});

	test("the long haul is the longest break between two worklogs on one issue", () => {
		const result = stats({
			worklogs: [
				// Logged all year, but never more than three months apart
				worklog("1", "2026-01-05", 1),
				worklog("1", "2026-04-01", 1),
				worklog("1", "2026-06-29", 1, { utcOffset: "+02:00" }),
				worklog("1", "2026-09-25", 1, { utcOffset: "+02:00" }),
				worklog("1", "2026-12-18", 1),
				// Left in February, back in July
				worklog("2", "2026-02-02", 1),
				worklog("2", "2026-02-03", 1),
				worklog("2", "2026-07-01", 1, { utcOffset: "+02:00" }),
				worklog("2", "2026-07-02", 1, { utcOffset: "+02:00" }),
				// One day: no break
				worklog("3", "2026-06-01", 1, { utcOffset: "+02:00" }),
			],
		});
		expect(result.longHaul).toEqual({
			key: "PASX-2",
			summary: "Summary of PASX-2",
			before: "2026-02-03",
			after: "2026-07-01",
			days: 148,
		});
	});
});

describe("when hours were logged", () => {
	test("the latest logging counts by when it was logged, the small hours as late evening", () => {
		const result = stats({
			worklogs: [
				// Started late, logged in the afternoon
				worklog("1", "2026-03-02", 1, {
					localTime: "23:00",
					loggedAt: "2026-03-03T15:00",
				}),
				worklog("2", "2026-03-03", 1, { loggedAt: "2026-03-03T22:15" }),
				// Logged at 01:30 on Sunday: later than 22:15
				worklog("3", "2026-03-04", 1, { loggedAt: "2026-03-08T01:30" }),
			],
		});
		expect(result.latestLogging).toEqual({
			time: "01:30",
			loggedOn: "2026-03-08",
			workedOn: "2026-03-04",
			issueKey: "PASP-3",
		});
	});

	test("hours logged on a Monday morning for earlier days", () => {
		const result = stats({
			worklogs: [
				// Last week's, logged Monday morning: counts
				worklog("1", "2026-03-05", 7.5, { loggedAt: "2026-03-09T08:30" }),
				worklog("1", "2026-03-06", 7.5, { loggedAt: "2026-03-09T10:59" }),
				// Logged Monday at 11:00 or later: too late for the morning
				worklog("1", "2026-03-04", 7.5, { loggedAt: "2026-03-09T11:00" }),
				// Monday's own hours, logged Monday morning: not catching up
				worklog("1", "2026-03-09", 7.5, { loggedAt: "2026-03-09T09:00" }),
			],
		});
		expect(result.mondayMorningShare).toBe(0.5);
	});

	test("hindsight: the worklog logged the most days late", () => {
		const result = stats({
			worklogs: [
				worklog("1", "2026-03-14", 2, { loggedAt: "2026-04-02T09:00" }),
				worklog("2", "2026-03-02", 2, { loggedAt: "2026-03-09T09:00" }),
			],
		});
		expect(result.hindsight).toEqual({
			workedOn: "2026-03-14",
			loggedOn: "2026-04-02",
			days: 19,
			issueKey: "PASX-1",
		});
	});

	test("logged the same day is no hindsight", () => {
		const result = stats({ worklogs: [worklog("1", "2026-03-02", 2)] });
		expect(result.hindsight).toBeNull();
		expect(result.mondayMorningShare).toBe(0);
	});

	test("top issues and projects rank by hours, ties going to the lowest key", () => {
		const result = stats({
			worklogs: [
				worklog("4", "2026-03-02", 5), // SO-4
				worklog("2", "2026-03-02", 5), // PASX-2
				worklog("3", "2026-03-03", 5), // PASP-3
			],
		});
		expect(result.topIssues.map((i) => i.key)).toEqual([
			"PASP-3",
			"PASX-2",
			"SO-4",
		]);
		expect(result.projects).toEqual([
			{ key: "PASP", name: "Project PASP", hours: 5, share: 1 / 3 },
			{ key: "PASX", name: "Project PASX", hours: 5, share: 1 / 3 },
			{ key: "SO", name: "Project SO", hours: 5, share: 1 / 3 },
		]);
	});

	test("top issues stop at five", () => {
		const result = stats({
			issues: ["1", "2", "3", "4", "5", "6"].map((id) =>
				issue(id, `PASX-${id}`),
			),
			worklogs: ["1", "2", "3", "4", "5", "6"].map((id) =>
				worklog(id, "2026-03-02", Number(id)),
			),
		});
		expect(result.topIssues.map((i) => i.key)).toEqual([
			"PASX-6",
			"PASX-5",
			"PASX-4",
			"PASX-3",
			"PASX-2",
		]);
	});

	test("issue keys tie in natural order", () => {
		const result = stats({
			issues: [issue("9", "PASX-9"), issue("10", "PASX-10")],
			worklogs: [worklog("10", "2026-03-02", 2), worklog("9", "2026-03-02", 2)],
		});
		expect(result.topIssues[0].key).toBe("PASX-9");
	});

	test("an empty year has no highlights", () => {
		const result = stats({});
		expect(result.totalHours).toBe(0);
		expect(result.topIssues).toEqual([]);
		expect(result.projects).toEqual([]);
		expect(result.busiestWeek).toBeNull();
		expect(result.latestLogging).toBeNull();
		expect(result.longestDay).toBeNull();
		expect(result.smallestWorklog).toBeNull();
		expect(result.longHaul).toBeNull();
		expect(result.fastestDone).toBeNull();
		expect(result.mostDiscussed).toBeNull();
		expect(result.cardio).toEqual({ moves: 0, mostMoved: null });
	});
});

describe("status changes", () => {
	test("cardio counts my own status changes this year", () => {
		const result = stats({
			changelogs: [
				change("1", "2026-02-01T10:00Z", toDo, inProgress),
				change("1", "2026-02-02T10:00Z", inProgress, inReview),
				change("1", "2026-02-03T10:00Z", inReview, done, colleague),
				change("2", "2026-02-01T10:00Z", toDo, inProgress),
				change("2", "2026-02-02T10:00Z", inProgress, done),
				change("2", "2026-02-03T10:00Z", done, inProgress),
				// Last year's doesn't count
				change("3", "2025-06-01T10:00Z", toDo, inProgress),
			],
		});
		expect(result.cardio).toEqual({
			moves: 5,
			mostMoved: { key: "PASX-2", summary: "Summary of PASX-2", moves: 3 },
		});
	});

	test("moving between two Done statuses is not finishing", () => {
		const result = stats({
			statuses: [...statuses, { id: "11", name: "Closed", category: "done" }],
			changelogs: [change("1", "2026-02-01T10:00Z", done, "11")],
		});
		expect(result.doneCount).toBe(0);
	});

	test("done counts my issues finished this year, whoever moved them", () => {
		const result = stats({
			issues: [
				issue("1", "PASX-1"),
				issue("2", "PASX-2"),
				issue("3", "PASP-3"),
				issue("4", "SO-4"),
				issue("5", "SO-5", [], { assignee: colleague }),
				issue("6", "SO-6"),
			],
			changelogs: [
				// Done, reopened and done again: counts once
				change("1", "2026-02-01T10:00Z", inProgress, done),
				change("1", "2026-02-02T10:00Z", done, inProgress),
				change("1", "2026-02-03T10:00Z", inProgress, done),
				// Moved to Done by a colleague at standup: still mine
				change("2", "2026-02-01T10:00Z", inProgress, done, colleague),
				// Finished last year
				change("3", "2025-12-31T22:00Z", inProgress, done),
				change("4", "2026-04-01T10:00Z", toDo, done),
				// A colleague's issue, moved by me
				change("5", "2026-04-01T10:00Z", inProgress, done),
				// Done this year, but reopened since
				change("6", "2026-04-01T10:00Z", inProgress, done),
				change("6", "2026-05-01T10:00Z", done, toDo, colleague),
			],
		});
		expect(result.doneCount).toBe(3);
	});

	test("an issue Canceled or with a resolution cause was dismissed, not done", () => {
		const result = stats({
			issues: [
				issue("1", "PASX-1"),
				issue("2", "PASX-2", [], { resolutionCause: "Won't Do" }),
				issue("3", "PASP-3"),
				issue("4", "SO-4", [], { resolutionCause: "Withdrawn" }),
				issue("5", "SO-5", [], {
					resolutionCause: "Won't Do",
					assignee: colleague,
				}),
			],
			changelogs: [
				change("1", "2026-02-01T10:00Z", toDo, inProgress),
				change("1", "2026-02-01T11:00Z", inProgress, done),
				// Dismissed fast: not the fastest done
				change("2", "2026-02-01T10:00Z", toDo, inProgress),
				change("2", "2026-02-01T10:05Z", inProgress, done, colleague),
				change("3", "2026-03-01T10:00Z", toDo, canceled),
				change("4", "2026-03-01T10:00Z", toDo, done),
				// A colleague's issue
				change("5", "2026-03-01T10:00Z", toDo, done),
			],
		});
		expect(result.doneCount).toBe(1);
		expect(result.fastestDone?.key).toBe("PASX-1");
		expect(result.dismissedCount).toBe(3);
	});

	test("fastest done runs from first In Progress to the last move to Done, round trips included", () => {
		const result = stats({
			changelogs: [
				// PASX-1: in progress 1 Feb 09:00, done, reopened, done again 3 Feb 09:00: 48 hours
				change("1", "2026-02-01T09:00Z", toDo, inProgress, colleague),
				change("1", "2026-02-01T09:30Z", inProgress, inReview),
				change("1", "2026-02-01T10:00Z", inReview, done),
				change("1", "2026-02-02T10:00Z", done, inProgress, colleague),
				change("1", "2026-02-03T09:00Z", inProgress, done, colleague),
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
	test("counts my comments this year; most discussed is the issue I commented on with the most comments ever", () => {
		const result = stats({
			issues: [
				issue(
					"1",
					"PASX-1",
					[
						comment(me, "2026-03-01T10:00Z"),
						comment(colleague, "2026-03-01T11:00Z"),
						comment(me, "2025-11-01T10:00Z"),
					],
					// More than the 20 Jira returns
					{ commentTotal: 37 },
				),
				// Discussed more, but not by me
				issue("2", "PASX-2", [comment(colleague, "2026-03-01T10:00Z")], {
					commentTotal: 90,
				}),
				issue("3", "PASP-3", [comment(me, "2026-05-01T10:00Z")]),
			],
		});
		expect(result.commentsWritten).toBe(2);
		expect(result.mostDiscussed).toEqual({
			key: "PASX-1",
			summary: "Summary of PASX-1",
			comments: 37,
		});
	});

	test("the away game is my comments in projects I logged no hours in", () => {
		const result = stats({
			issues: [
				issue("1", "PASX-1", [comment(me, "2026-03-01T10:00Z")]),
				issue("2", "SD-2", [
					comment(me, "2026-03-01T10:00Z"),
					comment(me, "2026-03-02T10:00Z"),
					comment(colleague, "2026-03-02T11:00Z"),
				]),
				issue("3", "SD-3", [comment(me, "2026-04-01T10:00Z")]),
				issue("4", "INC-4", [comment(me, "2026-04-01T10:00Z")]),
				// Last year's comment doesn't count
				issue("5", "INC-5", [comment(me, "2025-04-01T10:00Z")]),
			],
			worklogs: [worklog("1", "2026-03-02", 4)],
		});
		expect(result.awayGame).toEqual({
			comments: 4,
			issues: 3,
			projects: [
				{ key: "SD", name: "Project SD", comments: 3 },
				{ key: "INC", name: "Project INC", comments: 1 },
			],
		});
	});
});

test("created and assigned come straight from the counts", () => {
	const result = stats({ createdCount: 3, assignedCount: 142 });
	expect(result.created).toBe(3);
	expect(result.assigned).toBe(142);
});
