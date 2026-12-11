import { Hours } from "../../src/date-time/Hours";
import { describe, expect, test } from "vitest";
import { IsoDate } from "../../src/date-time/IsoWeek";
import {
	DayReport,
	type BekkTimecodeId,
	type JiraIssueId,
	LockDate,
} from "../../src/reconciliation/entities";
import {
	groupChangesByDate,
	lockedOutOfSyncDays,
	planSync,
	type ProposedChange,
} from "../../src/reconciliation/syncPreview";

const monday = IsoDate.parse("2025-02-03");
const tuesday = IsoDate.parse("2025-02-04");
const wednesday = IsoDate.parse("2025-02-05");
const firstCode = 201 as BekkTimecodeId;
const secondCode = 202 as BekkTimecodeId;
const issue = 101 as JiraIssueId;

const mismatchOn = (date: IsoDate) => {
	const report = DayReport.empty(date);
	report.comparisons.set(firstCode, {
		timecodeId: firstCode,
		bekkHours: Hours.of(1),
		matchedWorklogs: [{ issueId: issue, date, hoursWorked: Hours.of(2) }],
	});
	return report;
};

describe("planSync", () => {
	test("proposes only managed mismatches, including zero-hour removal and Jira-only work", () => {
		const firstDay = DayReport.empty(monday);
		firstDay.comparisons.set(firstCode, {
			timecodeId: firstCode,
			bekkHours: Hours.of(5),
			matchedWorklogs: [
				{ issueId: issue, date: monday, hoursWorked: Hours.of(2) },
			],
		});
		firstDay.comparisons.set(secondCode, {
			timecodeId: secondCode,
			bekkHours: Hours.of(3),
			matchedWorklogs: [],
		});
		firstDay.unmanagedEntries.push({
			timecodeId: 203 as BekkTimecodeId,
			date: monday,
			hoursWorked: Hours.of(7),
		});
		const nextDay = DayReport.empty(tuesday);
		nextDay.comparisons.set(firstCode, {
			timecodeId: firstCode,
			bekkHours: Hours.of(0),
			matchedWorklogs: [
				{ issueId: issue, date: tuesday, hoursWorked: Hours.of(1) },
				{ issueId: issue, date: tuesday, hoursWorked: Hours.of(2) },
			],
		});
		nextDay.comparisons.set(secondCode, {
			timecodeId: secondCode,
			bekkHours: Hours.of(1),
			matchedWorklogs: [
				{ issueId: issue, date: tuesday, hoursWorked: Hours.of(1) },
			],
		});
		nextDay.unmatchedJiraWorklogs.push({
			issueId: issue,
			date: tuesday,
			hoursWorked: Hours.of(4),
		});

		expect(
			planSync([firstDay, nextDay], LockDate.of(IsoDate.parse("2025-02-02"))),
		).toEqual([
			{
				date: monday,
				timecodeId: firstCode,
				currentHours: Hours.of(5),
				targetHours: Hours.of(2),
			},
			{
				date: monday,
				timecodeId: secondCode,
				currentHours: Hours.of(3),
				targetHours: Hours.of(0),
			},
			{
				date: tuesday,
				timecodeId: firstCode,
				currentHours: Hours.of(0),
				targetHours: Hours.of(3),
			},
		]);
	});

	test("produces no writes for an empty or in-sync week", () => {
		const unmatchedOnly = DayReport.empty(monday);
		unmatchedOnly.unmatchedJiraWorklogs.push({
			issueId: issue,
			date: monday,
			hoursWorked: Hours.of(2),
		});
		expect(
			planSync([unmatchedOnly], LockDate.of(IsoDate.parse("2025-02-02"))),
		).toEqual([]);
	});

	test("proposes no change on the lock date", () => {
		expect(planSync([mismatchOn(tuesday)], LockDate.of(tuesday))).toEqual([]);
	});

	test("proposes no change before the lock date", () => {
		expect(planSync([mismatchOn(monday)], LockDate.of(tuesday))).toEqual([]);
	});

	test("proposes a change after the lock date", () => {
		expect(planSync([mismatchOn(wednesday)], LockDate.of(tuesday))).toEqual([
			{
				date: wednesday,
				timecodeId: firstCode,
				currentHours: Hours.of(1),
				targetHours: Hours.of(2),
			},
		]);
	});

	test("proposes nothing while the lock date is unknown", () => {
		expect(planSync([mismatchOn(wednesday)], LockDate.unknown)).toEqual([]);
	});

	test("proposes changes on every day when nothing is locked yet", () => {
		expect(
			planSync([mismatchOn(monday), mismatchOn(wednesday)], LockDate.none).map(
				(change) => change.date,
			),
		).toEqual([monday, wednesday]);
	});
});

describe("lockedOutOfSyncDays", () => {
	test("lists locked days whose managed hours differ from Jira", () => {
		const inSync = DayReport.empty(monday);
		expect(
			lockedOutOfSyncDays(
				[inSync, mismatchOn(tuesday), mismatchOn(wednesday)],
				LockDate.of(tuesday),
			),
		).toEqual([tuesday]);
	});

	test("treats every day as locked while the lock date is unknown", () => {
		expect(
			lockedOutOfSyncDays(
				[mismatchOn(monday), mismatchOn(wednesday)],
				LockDate.unknown,
			),
		).toEqual([monday, wednesday]);
	});

	test("lists no days when nothing is locked yet", () => {
		expect(
			lockedOutOfSyncDays(
				[mismatchOn(monday), mismatchOn(wednesday)],
				LockDate.none,
			),
		).toEqual([]);
	});
});

describe("groupChangesByDate", () => {
	const change = (date: IsoDate, timecodeId: number): ProposedChange => ({
		date,
		timecodeId: timecodeId as BekkTimecodeId,
		currentHours: Hours.of(0),
		targetHours: Hours.of(1),
	});

	test("groups by day in order of first appearance", () => {
		const a = change(tuesday, 1);
		const b = change(monday, 2);
		const c = change(tuesday, 3);
		expect(groupChangesByDate([a, b, c])).toEqual([
			[tuesday, [a, c]],
			[monday, [b]],
		]);
	});

	test("no changes, no groups", () => {
		expect(groupChangesByDate([])).toEqual([]);
	});
});
