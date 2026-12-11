import type { JiraIssueKey } from "../data/issue";
import { Hours } from "../date-time/Hours";
import {
	IsoDate,
	IsoMonth,
	IsoWeek,
	NORWAY_TIMEZONE,
} from "../date-time/IsoWeek";
import type {
	RawChange,
	RawIssue,
	RawWorklog,
	StatusCategory,
	WrappedRaw,
} from "./raw";

export interface IssueRef {
	key: JiraIssueKey;
	summary: string;
}

export interface ProjectHours {
	key: string;
	name: string;
	hours: Hours;
	/** Of the total hours, 0–1. */
	share: number;
}

export interface WeekdayHours {
	hours: Hours;
	/** Distinct days on this weekday with a worklog. */
	days: number;
}

export interface WrappedStats {
	year: number;
	totalHours: Hours;
	/** Distinct days with a worklog. */
	daysLogged: number;
	/** Hours per day, for the days with a worklog, earliest first. */
	dailyHours: { date: IsoDate; hours: Hours }[];
	/** The five issues with the most hours, most first. `share` is of the total hours, 0–1. */
	topIssues: (IssueRef & { hours: Hours; share: number })[];
	/** Every project with hours, most first. */
	projects: ProjectHours[];
	busiestWeek: { week: IsoWeek; hours: Hours } | null;
	busiestMonth: { month: IsoMonth; hours: Hours } | null;
	/** Monday first: index 0 is Monday, 6 is Sunday. */
	weekdays: WeekdayHours[];
	/** The day with the most hours. */
	longestDay: { date: IsoDate; hours: Hours } | null;
	/** The shortest worklog. */
	smallestWorklog: (IssueRef & { minutes: number }) | null;
	/**
	 * The worklog logged latest in the day, counting the small hours as late
	 * evening. By when it was logged, not when the work started: Jira's UI
	 * suggests the time of logging as the start, so starts say little.
	 */
	latestLogging: {
		/** "23:14", in Norway. */
		time: string;
		loggedOn: IsoDate;
		workedOn: IsoDate;
		issueKey: JiraIssueKey;
	} | null;
	/** Of the total hours, 0–1: logged on a Monday morning, for earlier days. */
	mondayMorningShare: number;
	/** The worklog logged the most days after the day it was for. */
	hindsight: {
		workedOn: IsoDate;
		loggedOn: IsoDate;
		days: number;
		issueKey: JiraIssueKey;
	} | null;
	created: number;
	assigned: number;
	/**
	 * Issues assigned to the employee that were finished in the year, whoever
	 * moved them to Done. Dismissed issues don't count.
	 */
	doneCount: number;
	fastestDone: (IssueRef & { milliseconds: number }) | null;
	/**
	 * Issues assigned to the employee that went to Done in the year without
	 * being done: into Canceled, or with a resolution cause.
	 */
	dismissedCount: number;
	commentsWritten: number;
	/** Of the issues the employee commented on in the year, the one with the most comments ever. */
	mostDiscussed: (IssueRef & { comments: number }) | null;
	/** Comments in the year on issues in projects the employee logged no hours in. */
	awayGame: {
		comments: number;
		issues: number;
		/** Most comments first. */
		projects: { key: string; name: string; comments: number }[];
	};
	/**
	 * The longest break on one issue: the most days between two of the
	 * employee's worklogs on it in a row, `before` the break and `after` it.
	 */
	longHaul:
		| (IssueRef & { before: IsoDate; after: IsoDate; days: number })
		| null;
	/** Status changes the employee made in the year, and the issue they moved most. */
	cardio: { moves: number; mostMoved: (IssueRef & { moves: number }) | null };
}

/** How many issues `topIssues` holds. */
const topIssueCount = 5;

/**
 * The year's stats from the raw Jira data. Only the employee's own worklogs,
 * comments and status changes count, and only those in the year in Norway.
 * Ties go to the lowest issue or project key.
 */
export function computeStats(
	raw: WrappedRaw,
	year: number,
	accountId: string,
): WrappedStats {
	const inYear = (instant: string) =>
		IsoDate.fromDate(new Date(instant)).startsWith(`${year}-`);
	const issues = new Map(raw.issues.map((issue) => [issue.id, issue]));
	const ref = (issueId: string): IssueRef => {
		const issue = issues.get(issueId);
		return issue
			? { key: issue.key, summary: issue.summary }
			: // An issue the search didn't return: show its ID where the key would go.
				{ key: issueId as JiraIssueKey, summary: "" };
	};

	const worklogs = raw.worklogs
		.filter((log) => log.authorAccountId === accountId && inYear(log.started))
		.map((log) => ({
			...log,
			date: IsoDate.fromDate(new Date(log.started)),
			loggedOn: IsoDate.fromDate(new Date(log.created)),
			hours: Hours.fromSeconds(log.seconds),
		}));
	const totalHours = Hours.sum(worklogs.map((log) => log.hours));

	const topIssues = ranked(
		sumBy(worklogs, (log) => log.issueId),
		(id) => ref(id).key,
	)
		.slice(0, topIssueCount)
		.map(([id, hours]) => ({ ...ref(id), hours, share: hours / totalHours }));
	const projectName = (key: string) =>
		raw.issues.find((issue) => issue.projectKey === key)?.projectName ?? key;
	const projects = ranked(
		sumBy(worklogs, (log) => issues.get(log.issueId)?.projectKey ?? "?"),
		(key) => key,
	).map(([key, hours]) => ({
		key,
		name: projectName(key),
		hours,
		share: hours / totalHours,
	}));

	const busiestWeek = ranked(
		sumBy(worklogs, (log) => IsoWeek.fromIsoDate(log.date)),
		String,
	)[0];
	const busiestMonth = ranked(
		sumBy(worklogs, (log) => IsoMonth.fromIsoDate(log.date)),
		String,
	)[0];
	const weekdays = [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
		const logs = worklogs.filter(
			(log) => IsoDate.weekday(log.date) === weekday,
		);
		return {
			hours: Hours.sum(logs.map((log) => log.hours)),
			days: new Set(logs.map((log) => log.date)).size,
		};
	});

	const status = new Map(raw.statuses.map((s) => [s.id, s.category]));
	const canceled = new Set(
		raw.statuses.filter((s) => s.name === "Canceled").map((s) => s.id),
	);
	const changes = raw.changelogs.toSorted((a, b) =>
		a.created.localeCompare(b.created),
	);
	const myProjects = new Set(projects.map((project) => project.key));

	return {
		year,
		totalHours,
		daysLogged: new Set(worklogs.map((log) => log.date)).size,
		dailyHours: [...sumBy(worklogs, (log) => log.date)]
			.map(([date, hours]) => ({ date: date as IsoDate, hours }))
			.sort((a, b) => a.date.localeCompare(b.date)),
		topIssues,
		projects,
		busiestWeek: busiestWeek
			? { week: busiestWeek[0] as IsoWeek, hours: busiestWeek[1] }
			: null,
		busiestMonth: busiestMonth
			? { month: busiestMonth[0] as IsoMonth, hours: busiestMonth[1] }
			: null,
		weekdays,
		...worklogStats(worklogs, totalHours, ref),
		created: raw.createdCount,
		assigned: raw.assignedCount,
		...doneStats(raw.issues, changes, status, canceled, accountId, inYear, ref),
		...commentStats(raw.issues, accountId, inYear, myProjects),
		cardio: cardio(changes, accountId, inYear, ref),
	};
}

function sum(values: number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

function sumBy<T extends { hours: Hours }>(
	items: T[],
	key: (item: T) => string,
): Map<string, Hours> {
	const totals = new Map<string, Hours>();
	for (const item of items) {
		totals.set(
			key(item),
			Hours.add(totals.get(key(item)) ?? Hours.zero, item.hours),
		);
	}
	return totals;
}

/** Issue keys and project keys in natural order: PASX-9 before PASX-10. */
export const compareKeys = (a: string, b: string) =>
	a.localeCompare(b, "en", { numeric: true });

/** Entries highest first, ties going to the lowest sort key. */
function ranked<N extends number>(
	totals: Map<string, N>,
	sortKey: (id: string) => string,
): [string, N][] {
	return [...totals].sort(
		(a, b) => b[1] - a[1] || compareKeys(sortKey(a[0]), sortKey(b[0])),
	);
}

const timeFormat = new Intl.DateTimeFormat("en-GB", {
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
	timeZone: NORWAY_TIMEZONE,
});

/** Worklogs started before this hour count as the evening before. */
const dayStartsAtHour = 5;

/** Logged before this hour counts as morning, from `dayStartsAtHour`. */
const morningEndsAtHour = 11;

const dayMilliseconds = 24 * 3600_000;
/** Whole days from `from` to `to`. */
const daysBetween = (from: IsoDate, to: IsoDate) =>
	Math.round((Date.parse(to) - Date.parse(from)) / dayMilliseconds);

/** The time of day in Norway, "23:14", and minutes since `dayStartsAtHour` for ranking. */
function timeOfDay(instant: string) {
	const time = timeFormat.format(new Date(instant));
	const [hours, minutes] = time.split(":").map(Number);
	return {
		time,
		hours,
		lateness: ((hours - dayStartsAtHour + 24) % 24) * 60 + minutes,
	};
}

type DatedWorklog = RawWorklog & {
	date: IsoDate;
	loggedOn: IsoDate;
	hours: Hours;
};

/** Stats from the employee's worklogs alone. Ties go to the earliest worklog. */
function worklogStats(
	worklogs: DatedWorklog[],
	totalHours: Hours,
	ref: (issueId: string) => IssueRef,
): Pick<
	WrappedStats,
	| "longestDay"
	| "smallestWorklog"
	| "latestLogging"
	| "mondayMorningShare"
	| "hindsight"
	| "longHaul"
> {
	const byStart = worklogs.toSorted((a, b) =>
		a.started.localeCompare(b.started),
	);

	const longestDay = ranked(
		sumBy(byStart, (log) => log.date),
		String,
	)[0];

	let smallest: DatedWorklog | null = null;
	let latest: { log: DatedWorklog; time: string; lateness: number } | null =
		null;
	let hindsight: { log: DatedWorklog; days: number } | null = null;
	let mondayMorningHours = Hours.zero;
	for (const log of byStart) {
		if (
			log.seconds > 0 &&
			(smallest === null || log.seconds < smallest.seconds)
		)
			smallest = log;
		const logged = timeOfDay(log.created);
		if (latest === null || logged.lateness > latest.lateness)
			latest = { log, ...logged };
		const days = daysBetween(log.date, log.loggedOn);
		if (days > 0 && (hindsight === null || days > hindsight.days))
			hindsight = { log, days };
		const morning =
			logged.hours >= dayStartsAtHour && logged.hours < morningEndsAtHour;
		if (!morning || days <= 0) continue;
		if (IsoDate.weekday(log.loggedOn) === 1)
			mondayMorningHours = Hours.add(mondayMorningHours, log.hours);
	}

	const lastWorked = new Map<string, IsoDate>();
	const breaks = new Map<string, { before: IsoDate; after: IsoDate }>();
	const breakDays = new Map<string, number>();
	for (const log of byStart) {
		const before = lastWorked.get(log.issueId);
		lastWorked.set(log.issueId, log.date);
		if (!before) continue;
		const days = daysBetween(before, log.date);
		if (days > (breakDays.get(log.issueId) ?? 0)) {
			breakDays.set(log.issueId, days);
			breaks.set(log.issueId, { before, after: log.date });
		}
	}
	const longHaul = ranked(breakDays, (id) => ref(id).key)[0];

	return {
		longestDay: longestDay
			? { date: longestDay[0] as IsoDate, hours: longestDay[1] }
			: null,
		smallestWorklog: smallest && {
			...ref(smallest.issueId),
			minutes: Math.round(smallest.seconds / 60),
		},
		latestLogging: latest && {
			time: latest.time,
			loggedOn: latest.log.loggedOn,
			workedOn: latest.log.date,
			issueKey: ref(latest.log.issueId).key,
		},
		mondayMorningShare: totalHours > 0 ? mondayMorningHours / totalHours : 0,
		hindsight: hindsight && {
			workedOn: hindsight.log.date,
			loggedOn: hindsight.log.loggedOn,
			days: hindsight.days,
			issueKey: ref(hindsight.log.issueId).key,
		},
		longHaul: longHaul
			? {
					...ref(longHaul[0]),
					...breaks.get(longHaul[0])!,
					days: longHaul[1],
				}
			: null,
	};
}

function changesByIssue(changes: RawChange[]): Map<string, RawChange[]> {
	const grouped = new Map<string, RawChange[]>();
	for (const change of changes) {
		grouped.set(change.issueId, [
			...(grouped.get(change.issueId) ?? []),
			change,
		]);
	}
	return grouped;
}

/**
 * Done: issues assigned to the employee whose last status change was into
 * Done, in the year, by anyone. Who drags the card differs between teams, so
 * the assignee gets the credit. Teams can't delete issues, so they dismiss
 * them into Done too: now into the Canceled status, before that with a
 * resolution cause. Those were dismissed, not done. Fastest: among
 * the done ones, the shortest time from the issue first entering In Progress
 * to that move, round trips included.
 */
function doneStats(
	issues: RawIssue[],
	changes: RawChange[],
	status: Map<string, StatusCategory>,
	canceled: Set<string>,
	accountId: string,
	inYear: (instant: string) => boolean,
	ref: (issueId: string) => IssueRef,
): Pick<WrappedStats, "doneCount" | "fastestDone" | "dismissedCount"> {
	const isDone = (id: string) => status.get(id) === "done";
	const mine = new Map(
		issues
			.filter((issue) => issue.assigneeAccountId === accountId)
			.map((issue) => [issue.id, issue]),
	);
	let doneCount = 0;
	let fastest: { issueId: string; milliseconds: number } | null = null;
	let dismissedCount = 0;
	for (const [issueId, history] of changesByIssue(changes)) {
		const issue = mine.get(issueId);
		if (!issue) continue;
		const finished = history.findLast(
			(c) => isDone(c.toStatus) && !isDone(c.fromStatus),
		);
		const current = history.at(-1)?.toStatus ?? "";
		if (!finished || !isDone(current) || !inYear(finished.created)) continue;
		if (canceled.has(current) || issue.resolutionCause !== null) {
			dismissedCount++;
			continue;
		}
		doneCount++;
		const firstInProgress = history.find(
			(c) =>
				status.get(c.toStatus) === "indeterminate" &&
				c.created <= finished.created,
		);
		if (!firstInProgress) continue;
		const milliseconds =
			new Date(finished.created).getTime() -
			new Date(firstInProgress.created).getTime();
		if (
			fastest === null ||
			milliseconds < fastest.milliseconds ||
			(milliseconds === fastest.milliseconds &&
				compareKeys(ref(issueId).key, ref(fastest.issueId).key) < 0)
		) {
			fastest = { issueId, milliseconds };
		}
	}
	return {
		doneCount,
		fastestDone: fastest && {
			...ref(fastest.issueId),
			milliseconds: fastest.milliseconds,
		},
		dismissedCount,
	};
}

/** Status changes the employee made themselves in the year. */
function cardio(
	changes: RawChange[],
	accountId: string,
	inYear: (instant: string) => boolean,
	ref: (issueId: string) => IssueRef,
): WrappedStats["cardio"] {
	const moves = new Map<string, number>();
	for (const change of changes) {
		if (change.authorAccountId !== accountId || !inYear(change.created))
			continue;
		moves.set(change.issueId, (moves.get(change.issueId) ?? 0) + 1);
	}
	const most = ranked(moves, (id) => ref(id).key)[0];
	return {
		moves: sum([...moves.values()]),
		mostMoved: most ? { ...ref(most[0]), moves: most[1] } : null,
	};
}

function commentStats(
	issues: RawIssue[],
	accountId: string,
	inYear: (instant: string) => boolean,
	myProjects: Set<string>,
): Pick<WrappedStats, "commentsWritten" | "mostDiscussed" | "awayGame"> {
	const commented = issues
		.map((issue) => ({
			issue,
			mine: issue.comments.filter(
				(c) => c.authorAccountId === accountId && inYear(c.created),
			).length,
		}))
		.filter(({ mine }) => mine > 0);

	const discussed = ranked(
		new Map(commented.map(({ issue }) => [issue.key, issue.commentTotal])),
		(key) => key,
	)[0];
	const discussedIssue =
		discussed && issues.find((issue) => issue.key === discussed[0]);

	const away = commented.filter(
		({ issue }) => !myProjects.has(issue.projectKey),
	);
	const awayByProject = new Map<string, number>();
	for (const { issue, mine } of away) {
		awayByProject.set(
			issue.projectKey,
			(awayByProject.get(issue.projectKey) ?? 0) + mine,
		);
	}

	return {
		commentsWritten: sum(commented.map(({ mine }) => mine)),
		mostDiscussed:
			discussed && discussedIssue
				? {
						key: discussedIssue.key,
						summary: discussedIssue.summary,
						comments: discussed[1],
					}
				: null,
		awayGame: {
			comments: sum(away.map(({ mine }) => mine)),
			issues: away.length,
			projects: ranked(awayByProject, (key) => key).map(([key, comments]) => ({
				key,
				name:
					issues.find((issue) => issue.projectKey === key)?.projectName ?? key,
				comments,
			})),
		},
	};
}
