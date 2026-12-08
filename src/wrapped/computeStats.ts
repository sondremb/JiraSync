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

export interface WrappedStats {
	year: number;
	totalHours: number;
	/** Distinct days with a worklog. */
	daysLogged: number;
	topIssue: (IssueRef & { hours: number }) | null;
	topProject: {
		key: string;
		name: string;
		hours: number;
		/** Of the total hours, 0–1. */
		share: number;
	} | null;
	projectCount: number;
	busiestWeek: { week: IsoWeek; hours: number } | null;
	busiestMonth: { month: IsoMonth; hours: number } | null;
	/** ISO weekday, 1 = Monday. */
	favouriteWeekday: { weekday: number; hours: number } | null;
	/** Distinct Saturdays and Sundays with a worklog. */
	saturdays: number;
	sundays: number;
	/** The worklog that started latest in the day, counting the small hours as late evening. */
	latestStart: { time: string; date: IsoDate; issueKey: string } | null;
	created: number;
	assigned: number;
	/** Issues the employee moved to a Done status in the year. */
	doneCount: number;
	fastestDone: (IssueRef & { milliseconds: number }) | null;
	commentsWritten: number;
	mostDiscussed: (IssueRef & { comments: number }) | null;
	boomerang: (IssueRef & { reopened: number }) | null;
}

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

	const byIssue = sumBy(worklogs, (log) => log.issueId);
	const topIssueEntry = top(byIssue, (id) => ref(id).key);
	const byProject = sumBy(
		worklogs,
		(log) => issues.get(log.issueId)?.projectKey ?? "?",
	);
	const topProjectEntry = top(byProject, (key) => key);
	const projectName = (key: string) =>
		raw.issues.find((issue) => issue.projectKey === key)?.projectName ?? key;

	const busiestWeek = top(
		sumBy(worklogs, (log) => IsoWeek.fromIsoDate(log.date)),
		String,
	);
	const busiestMonth = top(
		sumBy(worklogs, (log) => IsoMonth.fromIsoDate(log.date)),
		String,
	);
	const weekday = top(
		sumBy(worklogs, (log) => String(IsoDate.weekday(log.date))),
		String,
	);
	const daysOn = (isoWeekday: number) =>
		new Set(
			worklogs
				.filter((log) => IsoDate.weekday(log.date) === isoWeekday)
				.map((log) => log.date),
		).size;

	const status = new Map(raw.statuses.map((s) => [s.id, s.category]));
	const changes = raw.changelogs.toSorted((a, b) =>
		a.created.localeCompare(b.created),
	);

	return {
		year,
		totalHours,
		daysLogged: new Set(worklogs.map((log) => log.date)).size,
		topIssue: topIssueEntry && {
			...ref(topIssueEntry[0]),
			hours: topIssueEntry[1],
		},
		topProject: topProjectEntry && {
			key: topProjectEntry[0],
			name: projectName(topProjectEntry[0]),
			hours: topProjectEntry[1],
			share: topProjectEntry[1] / totalHours,
		},
		projectCount: byProject.size,
		busiestWeek: busiestWeek && {
			week: busiestWeek[0] as IsoWeek,
			hours: busiestWeek[1],
		},
		busiestMonth: busiestMonth && {
			month: busiestMonth[0] as IsoMonth,
			hours: busiestMonth[1],
		},
		favouriteWeekday: weekday && {
			weekday: Number(weekday[0]),
			hours: weekday[1],
		},
		saturdays: daysOn(6),
		sundays: daysOn(7),
		latestStart: latestStart(worklogs, (id) => ref(id).key),
		created: raw.createdCount,
		assigned: raw.assignedCount,
		...doneStats(changes, status, accountId, inYear, ref),
		...commentStats(raw.issues, accountId, inYear),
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

/** The highest entry, ties going to the lowest sort key. Null when empty. */
function top(
	totals: Map<string, number>,
	sortKey: (id: string) => string,
): [string, number] | null {
	let best: [string, number] | null = null;
	for (const entry of totals) {
		if (
			best === null ||
			entry[1] > best[1] ||
			(entry[1] === best[1] &&
				compareKeys(sortKey(entry[0]), sortKey(best[0])) < 0)
		) {
			best = entry;
		}
	}
	return best;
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
 * Done: issues the employee moved into a Done status in the year. Fastest:
 * among those, the shortest time from the issue first entering In Progress
 * to the employee's last move to Done in the year, round trips included.
 */
function doneStats(
	changes: RawChange[],
	status: Map<string, StatusCategory>,
	accountId: string,
	inYear: (instant: string) => boolean,
	ref: (issueId: string) => IssueRef,
): Pick<WrappedStats, "doneCount" | "fastestDone"> {
	const isDone = (id: string) => status.get(id) === "done";
	let doneCount = 0;
	let fastest: { issueId: string; milliseconds: number } | null = null;
	for (const [issueId, history] of changesByIssue(changes)) {
		const myDones = history.filter(
			(c) =>
				c.authorAccountId === accountId &&
				isDone(c.toStatus) &&
				!isDone(c.fromStatus) &&
				inYear(c.created),
		);
		const lastDone = myDones.at(-1);
		if (!lastDone) continue;
		doneCount++;
		const firstInProgress = history.find(
			(c) =>
				status.get(c.toStatus) === "indeterminate" &&
				c.created <= lastDone.created,
		);
		if (!firstInProgress) continue;
		const milliseconds =
			new Date(lastDone.created).getTime() -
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
	const best = top(reopened, (id) => ref(id).key);
	return best && { ...ref(best[0]), reopened: best[1] };
}

function commentStats(
	issues: RawIssue[],
	accountId: string,
	inYear: (instant: string) => boolean,
): Pick<WrappedStats, "commentsWritten" | "mostDiscussed"> {
	let commentsWritten = 0;
	const perIssue = new Map<string, number>();
	for (const issue of issues) {
		const comments = issue.comments.filter((c) => inYear(c.created));
		commentsWritten += comments.filter(
			(c) => c.authorAccountId === accountId,
		).length;
		if (comments.length > 0) perIssue.set(issue.key, comments.length);
	}
	const best = top(perIssue, (key) => key);
	const issue = best && issues.find((i) => i.key === best[0]);
	return {
		commentsWritten,
		mostDiscussed:
			best && issue
				? { key: issue.key, summary: issue.summary, comments: best[1] }
				: null,
	};
}
