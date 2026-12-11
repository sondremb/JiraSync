import { Hours } from "../../../src/date-time/Hours";
import { describe, expect, test } from "vitest";
import { IsoDate } from "../../../src/date-time/IsoWeek";
import {
	DayReport,
	type BekkTimecodeId,
	type JiraIssueId,
} from "../../../src/reconciliation/entities";
import {
	cellState,
	toGridEntries,
	toUnmatchedRows,
	unmatchedCellState,
} from "../../../src/components/TimeTable/gridModel";

const monday = IsoDate.parse("2025-02-03");
const tuesday = IsoDate.parse("2025-02-04");
const managed = 201 as BekkTimecodeId;
const unmanaged = 202 as BekkTimecodeId;
const issue = 101 as JiraIssueId;

describe("toGridEntries", () => {
	test("groups comparisons across days without losing their Jira totals", () => {
		const first = DayReport.empty(monday);
		first.comparisons.set(managed, {
			timecodeId: managed,
			bekkHours: Hours.of(3),
			matchedWorklogs: [
				{ issueId: issue, date: monday, hoursWorked: Hours.of(1) },
				{ issueId: issue, date: monday, hoursWorked: Hours.of(2) },
			],
		});
		const second = DayReport.empty(tuesday);
		second.comparisons.set(managed, {
			timecodeId: managed,
			bekkHours: Hours.of(2),
			matchedWorklogs: [],
		});

		expect(toGridEntries([first, second])).toEqual([
			{
				id: managed,
				managed: true,
				days: {
					[monday]: { bekkHours: Hours.of(3), totalJiraHours: Hours.of(3) },
					[tuesday]: { bekkHours: Hours.of(2), totalJiraHours: Hours.of(0) },
				},
			},
		]);
	});

	test("sums unmanaged entries and leaves their Jira hours at zero", () => {
		const report = DayReport.empty(monday);
		report.unmanagedEntries.push(
			{ timecodeId: unmanaged, date: monday, hoursWorked: Hours.of(1) },
			{ timecodeId: unmanaged, date: monday, hoursWorked: Hours.of(2) },
		);
		expect(toGridEntries([report])).toEqual([
			{
				id: unmanaged,
				managed: false,
				days: {
					[monday]: { bekkHours: Hours.of(3), totalJiraHours: Hours.of(0) },
				},
			},
		]);
	});

	test("empty days and unmatched Jira work do not create misleading grid rows", () => {
		const report = DayReport.empty(monday);
		report.unmatchedJiraWorklogs.push({
			issueId: issue,
			date: monday,
			hoursWorked: Hours.of(2),
		});
		expect(toGridEntries([report, DayReport.empty(tuesday)])).toEqual([]);
	});

	test("rejects a timecode classified as both managed and unmanaged", () => {
		const first = DayReport.empty(monday);
		first.comparisons.set(managed, {
			timecodeId: managed,
			bekkHours: Hours.of(1),
			matchedWorklogs: [],
		});
		const second = DayReport.empty(tuesday);
		second.unmanagedEntries.push({
			timecodeId: managed,
			date: tuesday,
			hoursWorked: Hours.of(1),
		});
		expect(() => toGridEntries([first, second])).toThrow(
			"inconsistent management",
		);
	});
});

describe("toUnmatchedRows", () => {
	const otherIssue = 102 as JiraIssueId;

	test("gives one row per issue with its Jira hours summed per day", () => {
		const first = DayReport.empty(monday);
		first.unmatchedJiraWorklogs.push(
			{ issueId: otherIssue, date: monday, hoursWorked: Hours.of(1) },
			{ issueId: issue, date: monday, hoursWorked: Hours.of(2) },
			{ issueId: issue, date: monday, hoursWorked: Hours.of(0.5) },
		);
		const second = DayReport.empty(tuesday);
		second.unmatchedJiraWorklogs.push({
			issueId: issue,
			date: tuesday,
			hoursWorked: Hours.of(3),
		});

		expect(toUnmatchedRows([first, second])).toEqual([
			{ issueId: issue, days: { [monday]: 2.5, [tuesday]: 3 } },
			{ issueId: otherIssue, days: { [monday]: 1 } },
		]);
	});

	test("ignores matched and unmanaged hours", () => {
		const report = DayReport.empty(monday);
		report.comparisons.set(managed, {
			timecodeId: managed,
			bekkHours: Hours.of(1),
			matchedWorklogs: [
				{ issueId: issue, date: monday, hoursWorked: Hours.of(1) },
			],
		});
		report.unmanagedEntries.push({
			timecodeId: unmanaged,
			date: monday,
			hoursWorked: Hours.of(2),
		});
		expect(toUnmatchedRows([report])).toEqual([]);
	});
});

describe("unmatchedCellState", () => {
	test("a day with unmatched Jira hours is unmatched, without is empty", () => {
		expect(unmatchedCellState(Hours.of(2))).toBe("unmatched");
		expect(unmatchedCellState(undefined)).toBe("empty");
		expect(unmatchedCellState(Hours.zero)).toBe("empty");
	});
});

describe("cellState", () => {
	const day = (bekkHours: number, totalJiraHours: number) => ({
		bekkHours: Hours.of(bekkHours),
		totalJiraHours: Hours.of(totalJiraHours),
	});

	test("no hours in either system is empty, managed or not, locked or not", () => {
		expect(cellState(undefined, true, false)).toBe("empty");
		expect(cellState(day(0, 0), true, true)).toBe("empty");
		expect(cellState(day(0, 0), false, false)).toBe("empty");
	});

	test("unmanaged hours are never compared with Jira", () => {
		expect(cellState(day(2.5, 0), false, false)).toBe("unmanaged");
		expect(cellState(day(2.5, 0), false, true)).toBe("unmanaged");
	});

	test("matching hours are in sync, locked or not", () => {
		expect(cellState(day(7.5, 7.5), true, false)).toBe("inSync");
		expect(cellState(day(7.5, 7.5), true, true)).toBe("inSync");
	});

	test("differing hours change, unless the day is locked", () => {
		expect(cellState(day(0, 5), true, false)).toBe("willChange");
		expect(cellState(day(2, 0), true, false)).toBe("willChange");
		expect(cellState(day(0, 5), true, true)).toBe("lockedDiffers");
	});
});
