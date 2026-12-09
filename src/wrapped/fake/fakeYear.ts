import { IsoDate, IsoWeek } from "../../date-time/IsoWeek";
import type { RawStatus } from "../raw";

/**
 * Fake backend only: a year of Jira for the `wrapped` scenario, from 1 January
 * to three weeks before today, so the recent weeks the front page shows keep
 * their own fixtures. Generated from a fixed seed, so every run is the same.
 * It has a 50-hour week, a few Saturdays and a Sunday, a late-night logging,
 * hours logged on Monday mornings and on the first of the month, one worklog
 * logged weeks late, a 15-minute worklog, an issue reopened three times, a
 * 12-minute fix, plenty of comments, service desk issues with comments but
 * no hours, and two dismissed issues.
 */

export interface FakeYearIssue {
	id: number;
	key: string;
	projectKey: string;
	projectName: string;
	components: number[];
	summary: string;
	assigneeAccountId: string | null;
	resolutionCause: string | null;
}

export interface FakeYearWorklog {
	id: number;
	issueId: number;
	authorAccountId: string;
	date: IsoDate;
	started: Date;
	hours: number;
	created: Date;
}

export interface FakeYearChange {
	issueId: number;
	authorAccountId: string;
	created: Date;
	from: string;
	to: string;
}

export interface FakeYearComment {
	issueId: number;
	authorAccountId: string;
	created: Date;
}

export interface FakeYear {
	issues: FakeYearIssue[];
	worklogs: FakeYearWorklog[];
	changes: FakeYearChange[];
	comments: FakeYearComment[];
	statuses: (RawStatus & { name: string })[];
	createdCount: number;
	assignedCount: number;
}

export const emptyFakeYear: FakeYear = {
	issues: [],
	worklogs: [],
	changes: [],
	comments: [],
	statuses: [],
	createdCount: 0,
	assignedCount: 0,
};

const status = {
	toDo: "1",
	inProgress: "3",
	inReview: "10001",
	done: "10002",
	canceled: "10039",
};
const statuses: FakeYear["statuses"] = [
	{ id: status.toDo, name: "To Do", category: "new" },
	{ id: status.inProgress, name: "In Progress", category: "indeterminate" },
	{ id: status.inReview, name: "In Review", category: "indeterminate" },
	{ id: status.done, name: "Done", category: "done" },
	{ id: status.canceled, name: "Canceled", category: "done" },
];

const projectNames: Record<string, string> = {
	PASX: "PAS eksamen",
	PASP: "PAS prøver",
	SO: "Systemoppfølging",
	SD: "Servicedesk",
};

const issueSpecs: [key: string, summary: string, weight: number][] = [
	["PASX-142", "Ny påmeldingsflyt for privatister", 30],
	["PASX-93", "Feil i eksport til Excel", 8],
	["PASX-155", "Universell utforming av kandidatsiden", 10],
	["PASX-160", "Migrere til ny innloggingsløsning", 9],
	["PASX-171", "Tidssone-feil i eksamensplanen", 4],
	["PASP-14", "Oppgavebank for prøver", 12],
	["PASP-31", "Resultatvisning for skoleledere", 7],
	["PASP-40", "Oppgradere avhengigheter", 3],
	["SO-6", "Ukentlig driftsmøte", 6],
	["SO-9", "Overvåking og varsling", 4],
	// No hours: only comments, for the away game card.
	["SD-412", "Får ikke logget inn i prøveadministrasjonen", 0],
	["SD-430", "Elever får feilmelding ved innlevering", 0],
	["SD-455", "Tilgang for ny skole", 0],
	// Dismissed.
	["PASX-120", "PDF-eksport av resultater", 0],
	["PASP-27", "Egen side for prøvehistorikk", 0],
];

/** Dismissed the old way: in Done, with a resolution cause. */
const resolutionCauses: Record<string, string> = {
	"PASX-120": "Won't Do",
};

/** Assigned to the employee: the issues they finish. The rest are unassigned or a colleague's. */
const myIssues = new Set([
	"PASX-142",
	"PASX-155",
	"PASX-160",
	"PASX-171",
	"PASX-93",
	"PASP-14",
	"PASP-31",
	"PASP-40",
	"SO-9",
	"PASX-120",
	"PASP-27",
]);

/** Small, seeded PRNG (mulberry32), so the fake year never changes between runs. */
function random(seed: number) {
	return () => {
		seed |= 0;
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function createFakeYear({
	today,
	accountId,
	colleagueId,
}: {
	today: Date;
	accountId: string;
	colleagueId: string;
}): FakeYear {
	const next = random(2026);
	const year = Number(IsoDate.fromDate(today).slice(0, 4));
	const firstDay = IsoDate.parse(`${year}-01-01`);
	// The Sunday three weeks back: the front page's recent weeks stay as they are.
	let week = IsoWeek.fromDate(today);
	for (let i = 0; i < 3; i++) week = IsoWeek.previous(week);
	const lastDay = IsoWeek.sunday(week);
	if (lastDay < firstDay) return { ...emptyFakeYear, statuses };
	const days = IsoDate.range(firstDay, lastDay);

	const issues: FakeYearIssue[] = issueSpecs.map(([key, summary], index) => {
		const projectKey = key.split("-")[0];
		return {
			id: 30001 + index,
			key,
			projectKey,
			projectName: projectNames[projectKey],
			components: [],
			summary,
			assigneeAccountId: myIssues.has(key)
				? accountId
				: key.startsWith("SD-")
					? colleagueId
					: null,
			resolutionCause: resolutionCauses[key] ?? null,
		};
	});
	const byKey = (key: string) => issues.find((issue) => issue.key === key)!;
	const totalWeight = issueSpecs.reduce((sum, spec) => sum + spec[2], 0);
	const pickIssue = () => {
		let roll = next() * totalWeight;
		for (const [index, spec] of issueSpecs.entries()) {
			roll -= spec[2];
			if (roll <= 0) return issues[index];
		}
		return issues[0];
	};

	const worklogs: FakeYearWorklog[] = [];
	const log = (
		date: IsoDate,
		issue: FakeYearIssue,
		hours: number,
		time: { hours: number; minutes: number },
		author = accountId,
		created = IsoDate.toDateAt(date, time),
	) =>
		worklogs.push({
			id: 50000 + worklogs.length,
			issueId: issue.id,
			authorAccountId: author,
			date,
			started: IsoDate.toDateAt(date, time),
			hours,
			created,
		});
	/**
	 * When a working day's hours are logged: most the same afternoon, some
	 * weeks on the Monday morning after, and the last days of some months on
	 * the morning of the first.
	 */
	const loggedAt = (date: IsoDate) => {
		const monthEnd = IsoDate.addDays(date, 1).endsWith("-01");
		if (monthEnd && next() < 0.6)
			return IsoDate.toDateAt(IsoDate.addDays(date, 1), {
				hours: 9,
				minutes: 10,
			});
		const week = IsoWeek.fromIsoDate(date);
		if (Number(week.slice(-2)) % 3 === 0)
			return IsoDate.toDateAt(IsoWeek.monday(IsoWeek.next(week)), {
				hours: 8,
				minutes: 40,
			});
		return IsoDate.toDateAt(date, { hours: 15, minutes: 45 });
	};

	const splits = [[7.5], [4, 3.5], [3, 3, 1.5], [5, 2.5], [6, 1.5]];
	// A 50-hour week in late spring, the busiest of the year.
	const crunchWeek = IsoWeek.fromIsoDate(days[Math.floor(days.length * 0.42)]);
	const isHoliday = (date: IsoDate) => {
		const monthDay = date.slice(5);
		return (
			(monthDay >= "07-06" && monthDay <= "07-31") ||
			monthDay === "05-01" ||
			monthDay === "05-17" ||
			next() < 0.04
		);
	};

	for (const date of days) {
		const weekday = IsoDate.weekday(date);
		if (weekday >= 6 || isHoliday(date)) continue;
		const crunch = IsoWeek.fromIsoDate(date) === crunchWeek;
		const split = crunch ? [6, 4] : splits[Math.floor(next() * splits.length)];
		let hour = 8 + Math.floor(next() * 2);
		let minutes = next() < 0.5 ? 0 : 30;
		const created = loggedAt(date);
		for (const hours of split) {
			log(
				date,
				crunch ? byKey("PASX-142") : pickIssue(),
				hours,
				{ hours: hour, minutes },
				accountId,
				created,
			);
			hour += Math.floor(hours);
			minutes = (minutes + (hours % 1) * 60) % 60;
		}
		// A colleague works on the same issues, which must not count.
		if (next() < 0.3)
			log(date, pickIssue(), 2, { hours: 10, minutes: 0 }, colleagueId);
	}

	// Four Saturdays and a Sunday, spread over the year.
	const weekendDays = (weekday: number) =>
		days.filter((date) => IsoDate.weekday(date) === weekday);
	const saturdays = weekendDays(6);
	for (const fraction of [0.15, 0.4, 0.62, 0.85]) {
		const date = saturdays[Math.floor(saturdays.length * fraction)];
		if (date) log(date, byKey("SO-9"), 2, { hours: 11, minutes: 0 });
	}
	const sundays = weekendDays(7);
	const sunday = sundays[Math.floor(sundays.length * 0.7)];
	if (sunday) log(sunday, byKey("PASX-171"), 1.5, { hours: 20, minutes: 15 });
	// The latest logging: a late-night fix, logged at once.
	const lateDay = days.filter((d) => IsoDate.weekday(d) === 3)[10];
	if (lateDay)
		log(lateDay, byKey("PASX-171"), 0.25, { hours: 23, minutes: 47 });
	// Logged 19 days late.
	const forgotten = days.filter((d) => IsoDate.weekday(d) === 2)[12];
	if (forgotten)
		log(
			forgotten,
			byKey("SO-6"),
			1,
			{ hours: 14, minutes: 0 },
			accountId,
			IsoDate.toDateAt(IsoDate.addDays(forgotten, 19), {
				hours: 13,
				minutes: 5,
			}),
		);

	// Status changes, at fractions of the year so far.
	const at = (fraction: number, hours = 10, minutes = 0) =>
		IsoDate.toDateAt(days[Math.floor((days.length - 1) * fraction)], {
			hours,
			minutes,
		});
	const changes: FakeYearChange[] = [];
	const move = (
		key: string,
		created: Date,
		from: string,
		to: string,
		author = accountId,
	) =>
		changes.push({
			issueId: byKey(key).id,
			authorAccountId: author,
			created,
			from,
			to,
		});
	const lifecycle = (
		key: string,
		start: number,
		end: number,
		finisher = accountId,
	) => {
		move(key, at(start), status.toDo, status.inProgress);
		move(key, at((start + end) / 2), status.inProgress, status.inReview);
		move(key, at(end, 14), status.inReview, status.done, finisher);
	};
	lifecycle("PASX-142", 0.05, 0.6);
	lifecycle("PASX-155", 0.3, 0.45);
	lifecycle("PASX-160", 0.5, 0.8);
	lifecycle("PASP-14", 0.1, 0.35);
	// Moved to Done at standup by a colleague: still the employee's, as assignee.
	lifecycle("PASP-31", 0.55, 0.7, colleagueId);
	lifecycle("PASP-40", 0.2, 0.22);
	lifecycle("SO-9", 0.65, 0.9);
	// The fastest: in progress to done in 12 minutes.
	move("PASX-171", at(0.25, 23, 40), status.toDo, status.inProgress);
	move("PASX-171", at(0.25, 23, 52), status.inProgress, status.done);
	// The boomerang: done, reopened three times by a colleague testing it.
	move("PASX-93", at(0.1), status.toDo, status.inProgress);
	for (const [index, fraction] of [0.2, 0.4, 0.6].entries()) {
		move("PASX-93", at(fraction, 15), status.inProgress, status.done);
		move(
			"PASX-93",
			at(fraction + 0.05, 9),
			status.done,
			status.toDo,
			colleagueId,
		);
		move(
			"PASX-93",
			at(fraction + 0.05, 13 + index),
			status.toDo,
			status.inProgress,
		);
	}
	move("PASX-93", at(0.8, 15), status.inProgress, status.done);
	// Dismissed: to Done with a resolution cause after some work, and
	// straight to Canceled.
	move("PASX-120", at(0.2), status.toDo, status.inProgress);
	move("PASX-120", at(0.27), status.inProgress, status.done, colleagueId);
	move("PASP-27", at(0.5), status.toDo, status.canceled);

	// Comments: PASX-155 is the most discussed.
	const comments: FakeYearComment[] = [];
	const commentCounts: [string, number, number][] = [
		["PASX-155", 6, 9],
		["PASX-142", 5, 4],
		["PASX-93", 4, 5],
		["PASP-14", 3, 2],
		["PASX-160", 2, 3],
		["SO-9", 1, 1],
		["SD-412", 4, 6],
		["SD-430", 2, 3],
		["SD-455", 1, 1],
	];
	for (const [key, mine, theirs] of commentCounts) {
		for (let i = 0; i < mine + theirs; i++) {
			comments.push({
				issueId: byKey(key).id,
				authorAccountId: i < mine ? accountId : colleagueId,
				created: at(next(), 9 + Math.floor(next() * 7)),
			});
		}
	}

	return {
		issues,
		worklogs,
		changes,
		comments,
		statuses,
		createdCount: 3,
		assignedCount: 47,
	};
}
