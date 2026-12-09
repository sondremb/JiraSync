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
	key: string;
	summary: string;
}

export interface ProjectHours {
	key: string;
	name: string;
	hours: number;
	/** Of the total hours, 0–1. */
	share: number;
}

export interface WeekdayHours {
	hours: number;
	/** Distinct days on this weekday with a worklog. */
	days: number;
}

export interface WrappedStats {
	year: number;
	totalHours: number;
	/** Distinct days with a worklog. */
	daysLogged: number;
	/** The five issues with the most hours, most first. `share` is of the total hours, 0–1. */
	topIssues: (IssueRef & { hours: number; share: number })[];
	/** Every project with hours, most first. */
	projects: ProjectHours[];
	busiestWeek: { week: IsoWeek; hours: number } | null;
	busiestMonth: { month: IsoMonth; hours: number } | null;
	/** Monday first: index 0 is Monday, 6 is Sunday. */
	weekdays: WeekdayHours[];
	/** The worklog that started latest in the day, counting the small hours as late evening. */
	latestStart: { time: string; date: IsoDate; issueKey: string } | null;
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
	boomerang: (IssueRef & { reopened: number }) | null;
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
			: { key: issueId, summary: "" };
	};

	const worklogs = raw.worklogs
		.filter((log) => log.authorAccountId === accountId && inYear(log.started))
		.map((log) => ({
			...log,
			date: IsoDate.fromDate(new Date(log.started)),
			hours: log.seconds / 3600,
		}));
	const totalHours = sum(worklogs.map((log) => log.hours));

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
			hours: sum(logs.map((log) => log.hours)),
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
		topIssues,
		projects,
		busiestWeek: busiestWeek
			? { week: busiestWeek[0] as IsoWeek, hours: busiestWeek[1] }
			: null,
		busiestMonth: busiestMonth
			? { month: busiestMonth[0] as IsoMonth, hours: busiestMonth[1] }
			: null,
		weekdays,
		latestStart: latestStart(worklogs, (id) => ref(id).key),
		created: raw.createdCount,
		assigned: raw.assignedCount,
		...doneStats(raw.issues, changes, status, canceled, accountId, inYear, ref),
		...commentStats(raw.issues, accountId, inYear, myProjects),
		boomerang: boomerang(changes, status, inYear, ref),
	};
}

function sum(values: number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

function sumBy<T extends { hours: number }>(
	items: T[],
	key: (item: T) => string,
): Map<string, number> {
	const totals = new Map<string, number>();
	for (const item of items) {
		totals.set(key(item), (totals.get(key(item)) ?? 0) + item.hours);
	}
	return totals;
}

/** Issue keys and project keys in natural order: PASX-9 before PASX-10. */
export const compareKeys = (a: string, b: string) =>
	a.localeCompare(b, "en", { numeric: true });

/** Entries highest first, ties going to the lowest sort key. */
function ranked(
	totals: Map<string, number>,
	sortKey: (id: string) => string,
): [string, number][] {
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

function latestStart(
	worklogs: (RawWorklog & { date: IsoDate })[],
	keyOf: (issueId: string) => string,
): WrappedStats["latestStart"] {
	let best: {
		score: number;
		log: RawWorklog & { date: IsoDate };
		time: string;
	} | null = null;
	for (const log of worklogs) {
		const time = timeFormat.format(new Date(log.started));
		const [hours, minutes] = time.split(":").map(Number);
		const score = ((hours - dayStartsAtHour + 24) % 24) * 60 + minutes;
		if (best === null || score > best.score) best = { score, log, time };
	}
	return (
		best && {
			time: best.time,
			date: best.log.date,
			issueKey: keyOf(best.log.issueId),
		}
	);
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

/** The issue moved out of Done most often in the year, by anyone. */
function boomerang(
	changes: RawChange[],
	status: Map<string, StatusCategory>,
	inYear: (instant: string) => boolean,
	ref: (issueId: string) => IssueRef,
): WrappedStats["boomerang"] {
	const isDone = (id: string) => status.get(id) === "done";
	const reopened = new Map<string, number>();
	for (const change of changes) {
		if (
			isDone(change.fromStatus) &&
			!isDone(change.toStatus) &&
			inYear(change.created)
		) {
			reopened.set(change.issueId, (reopened.get(change.issueId) ?? 0) + 1);
		}
	}
	const best = ranked(reopened, (id) => ref(id).key)[0];
	return best ? { ...ref(best[0]), reopened: best[1] } : null;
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
