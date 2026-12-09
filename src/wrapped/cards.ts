import { IsoDate, IsoMonth, IsoWeek, formatHours } from "../date-time/IsoWeek";
import { nb } from "date-fns/locale/nb";
import type { WeekdayHours, WrappedStats } from "./computeStats";
import { personaFor } from "./persona";

/** The colour scheme of a card, a modifier in `Wrapped.module.css`. */
export type CardTheme =
	| "sunrise"
	| "lagoon"
	| "grape"
	| "lime"
	| "ember"
	| "night";

/** A ranked row: an issue or a project, and its number. */
export interface ListRow {
	/** "#2" */
	rank?: string;
	key: string;
	detail?: string;
	value: string;
}

/** What a story card shows under its caption, before its lines. */
/** How many hours a day had, from 0 (none) to 4 (a long day). */
export type HeatLevel = 0 | 1 | 2 | 3 | 4;

/** One column of the year heatmap: Monday to Sunday. */
export interface HeatmapWeek {
	/** "mar", on the week the month starts in. */
	month?: string;
	/** In the year's busiest week. */
	busiest: boolean;
	/** Monday first. Null outside the year, or after the stats were generated. */
	days: (HeatLevel | null)[];
}

export type CardVisual =
	| {
			kind: "heatmap";
			weeks: HeatmapWeek[];
			/** What the heatmap shows, for screen readers. */
			label: string;
	  }
	| { kind: "list"; rows: ListRow[] }
	| { kind: "facts"; facts: { label: string; value: string }[] };

export interface StoryCard {
	kind: "story";
	id: string;
	theme: CardTheme;
	kicker: string;
	/** The big text: a number, a key or a name. */
	headline: string;
	/** Under the headline, smaller. */
	caption?: string;
	visual?: CardVisual;
	lines: string[];
	/** After the lines: a small label, and a line about it. */
	notes?: { label: string; text: string }[];
}

export interface OutroFact {
	label: string;
	value: string;
	/** Smaller, under the value. */
	detail?: string;
	/** A `wide` fact gets a row of its own, for values too long for a tile, like issue keys. */
	wide?: boolean;
}

export interface OutroCard {
	kind: "outro";
	id: "outro";
	theme: CardTheme;
	/** Small, above the title. */
	kicker: string;
	/** The persona's name. */
	title: string;
	facts: OutroFact[];
	/** "Per 8. desember 2026" */
	asOf: string;
}

export type WrappedCard = StoryCard | OutroCard;

/** "1 time", "3 timer". */
export const plural = (count: number, one: string, many: string) =>
	`${formatCount(count)} ${count === 1 ? one : many}`;

const formatCount = (count: number) =>
	new Intl.NumberFormat("nb-NO").format(count);

/** Hours rounded to the half hour, with a decimal comma: "1 482,5". */
const roundHours = (hours: number) => formatHours(Math.round(hours * 2) / 2);
const hoursText = (hours: number) =>
	`${roundHours(hours)} ${Math.round(hours * 2) / 2 === 1 ? "time" : "timer"}`;
/** An average, to one decimal: "7,4". */
const formatAverage = (hours: number) =>
	new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 1 }).format(hours);
const percent = (share: number) => `${Math.round(share * 100)} %`;

const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);
/** "14. mars" */
const dayText = (date: IsoDate) =>
	IsoDate.format(date, "d. MMMM", { locale: nb });

/** "12 minutter", "5 timer", "3 dager". */
export function formatDuration(milliseconds: number): string {
	const minutes = Math.max(1, Math.round(milliseconds / 60_000));
	if (minutes < 60) return plural(minutes, "minutt", "minutter");
	const hours = Math.round(minutes / 60);
	if (hours < 48) return plural(hours, "time", "timer");
	return plural(Math.round(hours / 24), "dag", "dager");
}

/**
 * Silly units for the year's hours. Each person gets one, picked by their
 * hours, so colleagues comparing cards see different ones. Inside jokes go here.
 */
export const hourUnits: { hours: number; line: (count: string) => string }[] = [
	{ hours: 24, line: (n) => `Det er ${n} døgn. Uten pauser.` },
	{
		// The extended trilogy: 228 + 235 + 263 minutes.
		hours: 726 / 60,
		line: (n) =>
			`Nok til å se Ringenes Herre ${n} ganger. Extended Edition, så klart.`,
	},
	{
		// NRK's slow TV from 2011: 134 hours and 42 minutes.
		hours: 134.7,
		line: (n) =>
			`Eller «Hurtigruten minutt for minutt» ${n} ganger. Bergen–Kirkenes, om og om igjen.`,
	},
	{
		// Bergensbanen, Oslo S to Bergen: about seven hours.
		hours: 7,
		line: (n) =>
			`Eller Oslo–Bergen med toget ${n} ganger. Finse i alle årstider.`,
	},
	{
		// Oslo–Tokyo with one stop: about 16 hours each way.
		hours: 32,
		line: (n) =>
			`Eller tur-retur Oslo–Tokyo ${n} ganger. Med mellomlanding, uten jetlag.`,
	},
];

/** The hours in one of `hourUnits`, at least twice over. Null for a year too short for any. */
export function hoursUnitLine(totalHours: number): string | null {
	const fitting = hourUnits.filter((unit) => totalHours / unit.hours >= 2);
	if (fitting.length === 0) return null;
	const unit = fitting[Math.floor(totalHours) % fitting.length];
	return unit.line(formatCount(Math.round(totalHours / unit.hours)));
}

/** The Årets sak card's verdict, from the issue's share of the year's hours. */
export function topIssueLine(share: number): string {
	if (share >= 0.995)
		return "Hver eneste time, hele året. Det er ikke en sak lenger, det er et ekteskap.";
	if (share >= 0.75) return "Tre av fire timer. Resten var vel lunsj.";
	if (share >= 0.5)
		return "Mer enn halve året ditt. Den fortjener en plass i takketalen.";
	if (share >= 0.25)
		return `Omtrent hver ${Math.round(1 / share)}. time gikk hit.`;
	return "Du spredte deg godt, men denne stakk av med seieren.";
}

/** Weekdays with fewer logged days than this are too few for an average. */
const minDaysForAverage = 4;

/** Average hours per logged day, or null with too few days. */
const average = ({ hours, days }: WeekdayHours) =>
	days >= minDaysForAverage ? hours / days : null;

/** Fridays at least this much shorter than the other weekdays get a line. */
const shortFriday = 0.93;

/** "Fredag: 6,8 timer i snitt. Vi skjønner." when Fridays are shorter than Monday to Thursday. */
export function fridayLine(weekdays: WeekdayHours[]): string | null {
	const friday = average(weekdays[4]);
	const others = weekdays
		.slice(0, 4)
		.map(average)
		.filter((value) => value !== null);
	if (friday === null || others.length === 0) return null;
	const rest = others.reduce((a, b) => a + b, 0) / others.length;
	return friday < rest * shortFriday
		? `Fredag: ${formatAverage(friday)} timer i snitt. Vi skjønner.`
		: null;
}

/**
 * The cards, in order. Cards with nothing to say for this year are left out.
 * Only peaks and quirks: never lows or shortfalls.
 */
export function wrappedCards(
	stats: WrappedStats,
	generatedOn: IsoDate,
): WrappedCard[] {
	return [
		intro(stats),
		totalHours(stats),
		projects(stats),
		yearCard(stats, generatedOn),
		afterHours(stats),
		loggingHabits(stats),
		done(stats),
		cardio(stats),
		comments(stats),
		awayGame(stats),
		longHaul(stats),
		topIssues(stats),
		topIssue(stats),
		persona(stats),
		outro(stats, generatedOn),
	].filter((card) => card !== null);
}

function intro(stats: WrappedStats): StoryCard {
	return {
		kind: "story",
		id: "intro",
		theme: "sunrise",
		kicker: "JiraSync presenterer",
		headline: `Ditt Jira-år ${stats.year}`,
		lines: [
			"Timer, saker, kommentarer og noen vaner vi la merke til.",
			"Bla nedover. Vi har talt alt.",
		],
	};
}

/** A longest day of more than this many hours gets a note. */
const longDayHours = 9;
/** A longest day of at least this many hours gets a question. */
const overtimeDinnerHours = 10;
/** A smallest worklog under this many minutes gets a note. */
const smallWorklogMinutes = 60;

function totalHours(stats: WrappedStats): StoryCard {
	const unit = hoursUnitLine(stats.totalHours);
	const onlyProject = stats.projects.length === 1 ? stats.projects[0] : null;
	const longest =
		stats.longestDay && stats.longestDay.hours > longDayHours
			? stats.longestDay
			: null;
	const smallest =
		stats.smallestWorklog && stats.smallestWorklog.minutes < smallWorklogMinutes
			? stats.smallestWorklog
			: null;
	return {
		kind: "story",
		id: "hours",
		theme: "lagoon",
		kicker: "I år førte du",
		headline: roundHours(stats.totalHours),
		caption: "timer i Jira",
		lines:
			stats.daysLogged === 0
				? ["Jira og du tok det med ro i år. Det er også en stil."]
				: [
						...(unit ? [unit] : []),
						...(onlyProject ? [`Alt sammen i ${onlyProject.name}.`] : []),
					],
		notes: [
			...(smallest
				? [
						{
							label: "Minste føring",
							text: `${plural(smallest.minutes, "minutt", "minutter")} på ${smallest.key}. Hvert minutt teller.`,
						},
					]
				: []),
			...(longest
				? [
						{
							label: "Lengste dag",
							text: `${capitalize(dayText(longest.date))}, ${hoursText(longest.hours)}.${longest.hours >= overtimeDinnerHours ? " Ble det overtidsmat?" : ""}`,
						},
					]
				: []),
		],
	};
}

/** Only with two projects or more: one project is a line on the hours card. */
function projects(stats: WrappedStats): StoryCard | null {
	const [top, ...rest] = stats.projects;
	if (!top || rest.length === 0) return null;
	return {
		kind: "story",
		id: "projects",
		theme: "lime",
		kicker: "Hjemmebane",
		headline: top.name,
		caption: `${top.key} · ${percent(top.share)} av timene dine`,
		visual: {
			kind: "list",
			rows: stats.projects.slice(0, 5).map((project) => ({
				key: project.key,
				detail: project.name,
				value: percent(project.share),
			})),
		},
		lines: top.share >= 0.9 ? ["Trofast...ish"] : [],
	};
}

/** A day's hours as a heat level: a normal day is 3, a long one 4. */
export function heatLevel(hours: number): HeatLevel {
	if (hours <= 0) return 0;
	if (hours < 4) return 1;
	if (hours < 7) return 2;
	if (hours <= 9) return 3;
	return 4;
}

/**
 * The year as columns of weeks, Monday to Sunday, from the week of 1 January
 * to the week of 31 December. Days after `generatedOn` are left blank, so the
 * rest of the year doesn't look like days off.
 */
export function yearHeatmap(
	stats: Pick<WrappedStats, "year" | "dailyHours" | "busiestWeek">,
	generatedOn: IsoDate,
): HeatmapWeek[] {
	const prefix = `${stats.year}-`;
	const first = `${prefix}01-01` as IsoDate;
	const last = `${prefix}12-31` as IsoDate;
	const hours = new Map(stats.dailyHours.map((day) => [day.date, day.hours]));
	const weeks: HeatmapWeek[] = [];
	for (
		let monday = IsoDate.addDays(first, 1 - IsoDate.weekday(first));
		monday <= last;
		monday = IsoDate.addDays(monday, 7)
	) {
		const dates = [0, 1, 2, 3, 4, 5, 6].map((day) =>
			IsoDate.addDays(monday, day),
		);
		const monthStart = dates.find(
			(date) => date.startsWith(prefix) && date.endsWith("-01"),
		);
		weeks.push({
			month: monthStart
				? IsoDate.format(monthStart, "MMM", { locale: nb }).slice(0, 3)
				: undefined,
			busiest: IsoWeek.fromIsoDate(monday) === stats.busiestWeek?.week,
			days: dates.map((date) =>
				date.startsWith(prefix) && date <= generatedOn
					? heatLevel(hours.get(date) ?? 0)
					: null,
			),
		});
	}
	return weeks;
}

/** The year at a glance, with the busiest week as the headline. Only with hours. */
function yearCard(stats: WrappedStats, generatedOn: IsoDate): StoryCard | null {
	const busiest = stats.busiestWeek;
	if (!busiest) return null;
	const week = IsoWeek.toParts(busiest.week).week;
	const friday = fridayLine(stats.weekdays);
	return {
		kind: "story",
		id: "year",
		theme: "ember",
		kicker: "Året ditt",
		headline: `Uke ${week}`,
		caption: `${capitalize(hoursText(busiest.hours))}. Årets travleste uke.`,
		visual: {
			kind: "heatmap",
			weeks: yearHeatmap(stats, generatedOn),
			label: `Timer per dag i ${stats.year}, én rute per dag. Travleste uke: uke ${week}.`,
		},
		lines: [
			...(stats.busiestMonth
				? [`Travleste måned: ${IsoMonth.name(stats.busiestMonth.month)}.`]
				: []),
			...(friday ? [friday] : []),
		],
	};
}

/** From 18:00, or in the small hours. */
function lateHour(time: string): boolean {
	const hour = Number(time.slice(0, 2));
	return hour >= 18 || hour < 5;
}

/** Only with a weekend day or a late logging to show. */
function afterHours(stats: WrappedStats): StoryCard | null {
	const [saturdays, sundays] = stats.weekdays.slice(5);
	const weekendHours = saturdays.hours + sundays.hours;
	const late =
		stats.latestLogging && lateHour(stats.latestLogging.time)
			? stats.latestLogging
			: null;
	if (saturdays.days === 0 && sundays.days === 0 && !late) return null;
	return {
		kind: "story",
		id: "after-hours",
		theme: "night",
		kicker: "Etter stengetid",
		headline: "Mens andre hadde fri",
		visual: {
			kind: "facts",
			facts: [
				...(saturdays.days > 0
					? [{ label: "Lørdager", value: formatCount(saturdays.days) }]
					: []),
				...(sundays.days > 0
					? [{ label: "Søndager", value: formatCount(sundays.days) }]
					: []),
				...(late ? [{ label: "Seneste føring", value: late.time }] : []),
			],
		},
		lines: [
			...(weekendHours > 0
				? [
						`${capitalize(hoursText(weekendHours))} i helgene. Vi sier ingenting.`,
					]
				: []),
			...(late ? [lateLoggingLine(late)] : []),
		],
	};
}

/** The latest logging: about the day itself, or a day gone by. */
export function lateLoggingLine({
	time,
	loggedOn,
	workedOn,
	issueKey,
}: NonNullable<WrappedStats["latestLogging"]>): string {
	// Logged after midnight counts as the evening before.
	const evening =
		Number(time.slice(0, 2)) < 5 ? IsoDate.addDays(loggedOn, -1) : loggedOn;
	if (workedOn >= evening)
		return `Kl. ${time} førte du timer på ${issueKey}. Enten jobbet du sent, eller så kom du på det i senga.`;
	return `Kl. ${time} førte du timene for ${dayText(workedOn)}. Det kunne visst ikke vente til i morgen.`;
}

/** Hours logged on Monday mornings from this share of the year make the logging card. */
const mondayMorningShare = 0.15;
/** A worklog logged this many days late or more makes the logging card. */
const hindsightDays = 7;

/**
 * When hours were logged, not worked. Only with a habit worth poking fun
 * at: Monday mornings before the weekly lock, or a worklog long after the fact.
 */
function loggingHabits(stats: WrappedStats): StoryCard | null {
	const monday =
		stats.mondayMorningShare >= mondayMorningShare
			? stats.mondayMorningShare
			: null;
	const hindsight =
		stats.hindsight && stats.hindsight.days >= hindsightDays
			? stats.hindsight
			: null;
	const lines = hindsight
		? [
				`Timene for ${dayText(hindsight.workedOn)} kom inn ${dayText(hindsight.loggedOn)}, ${plural(hindsight.days, "dag", "dager")} senere. For en hukommelse.`,
			]
		: [];
	if (monday === null && lines.length === 0) return null;
	return {
		kind: "story",
		id: "logging",
		theme: "sunrise",
		kicker: "Føringsvaner",
		...(monday !== null
			? {
					headline: percent(monday),
					caption: "av timene dine ble ført mandag morgen",
				}
			: { headline: "Vi la merke til noe." }),
		lines: lines.length > 0 ? lines : ["Uka er ikke over før låsen sier det."],
	};
}

function persona(stats: WrappedStats): StoryCard {
	const { name, line } = personaFor(stats);
	return {
		kind: "story",
		id: "persona",
		theme: "sunrise",
		kicker: "Din Jira-personlighet",
		headline: name,
		caption: `${formatCount(stats.created)} opprettet · ${formatCount(stats.assigned)} tildelt`,
		lines: [line],
	};
}

/** Beyond this, the fastest finish is no boast. */
const slowFastest = 14 * 24 * 3600_000;

/**
 * Dismissed issues are a line, not a card: few have more than a handful. The
 * line turns when they are half as many as the done ones or more.
 */
function done(stats: WrappedStats): StoryCard {
	const { doneCount, dismissedCount } = stats;
	const fastest = stats.fastestDone;
	const lines =
		fastest && fastest.milliseconds < slowFastest
			? [
					`Raskest: ${fastest.key} gikk fra In Progress til Done på ${formatDuration(fastest.milliseconds)}.`,
					fastest.milliseconds < 3600_000
						? "Blunket du, gikk du glipp av den."
						: "Effektivt.",
				]
			: doneCount === 0
				? ["Sakene dine er fortsatt underveis. Det beste venter."]
				: fastest
					? ["Gode ting tar tid."]
					: ["Rett i mål, uten omveier."];
	const dismissed =
		dismissedCount === 0
			? []
			: [
					`Pluss ${plural(dismissedCount, "sak", "saker")} lagt i skuffen.${dismissedCount * 2 >= doneCount ? " Backloggen takker for ryddingen." : ""}`,
				];
	return {
		kind: "story",
		id: "done",
		theme: "lagoon",
		kicker: "I mål",
		headline: formatCount(doneCount),
		caption: `${doneCount === 1 ? "sak" : "saker"} med navnet ditt på havnet i Done`,
		lines: [...lines, ...dismissed],
	};
}

function comments(stats: WrappedStats): StoryCard {
	const discussed = stats.mostDiscussed;
	return {
		kind: "story",
		id: "comments",
		theme: "sunrise",
		kicker: "Du hadde mye på hjertet",
		headline: formatCount(stats.commentsWritten),
		caption: `${stats.commentsWritten === 1 ? "kommentar" : "kommentarer"} skrevet`,
		visual: discussed
			? {
					kind: "list",
					rows: [
						{
							key: discussed.key,
							detail: discussed.summary,
							value: plural(discussed.comments, "kommentar", "kommentarer"),
						},
					],
				}
			: undefined,
		lines: discussed
			? ["Den mest diskuterte saken du var med i. Noen hadde meninger."]
			: ["Du lar koden snakke for seg."],
	};
}

/** Only with comments outside the projects the employee logs hours in. */
function awayGame(stats: WrappedStats): StoryCard | null {
	const away = stats.awayGame;
	if (away.comments === 0) return null;
	return {
		kind: "story",
		id: "away-game",
		theme: "lime",
		kicker: "Bortekamp",
		headline: formatCount(away.comments),
		caption: `${away.comments === 1 ? "kommentar" : "kommentarer"} i prosjekter du ikke fører timer på`,
		visual: {
			kind: "list",
			rows: away.projects.slice(0, 3).map((project) => ({
				key: project.key,
				detail: project.name,
				value: formatCount(project.comments),
			})),
		},
		lines: [
			away.issues === 1
				? "Én sak, langt hjemmefra. Du stilte opp likevel."
				: `Fordelt på ${formatCount(away.issues)} saker. Du stiller opp der det brenner.`,
		],
	};
}

/** A break shorter than this many days is a holiday, not a long haul. */
const longHaulDays = 60;

/** Only with an issue left for months, then picked up again. */
function longHaul(stats: WrappedStats): StoryCard | null {
	const issue = stats.longHaul;
	if (!issue || issue.days < longHaulDays) return null;
	return {
		kind: "story",
		id: "long-haul",
		theme: "ember",
		kicker: "Langdistansen",
		headline: issue.key,
		caption: issue.summary,
		lines: [
			`Etter ${dayText(issue.before)} ble det stille. ${capitalize(plural(issue.days, "dag", "dager"))} senere, ${dayText(issue.after)}, var dere sammen igjen.`,
			"Noen saker slipper deg aldri helt.",
		],
	};
}

/** Only with a status change by the employee. */
function cardio(stats: WrappedStats): StoryCard | null {
	const { moves, mostMoved } = stats.cardio;
	if (moves === 0) return null;
	const favourite = mostMoved && mostMoved.moves > 1 ? mostMoved : null;
	return {
		kind: "story",
		id: "cardio",
		theme: "lime",
		kicker: "Jira-cardio",
		headline: formatCount(moves),
		caption:
			moves === 1
				? "statusendring, gjort av deg"
				: "statusendringer, gjort av deg",
		visual: favourite
			? {
					kind: "list",
					rows: [
						{
							key: favourite.key,
							detail: favourite.summary,
							value: plural(favourite.moves, "gang", "ganger"),
						},
					],
				}
			: undefined,
		lines: [
			...(favourite ? ["Den du flyttet mest. Den kom seg rundt."] : []),
			"Teller som trening, hvis du spør oss.",
		],
	};
}

/** The countdown before Årets sak: number five to two, or the joke when there is only one. */
function topIssues(stats: WrappedStats): StoryCard | null {
	if (stats.topIssues.length === 0) return null;
	const runnersUp = stats.topIssues.slice(1).toReversed();
	if (runnersUp.length === 0)
		return {
			kind: "story",
			id: "top-issues",
			theme: "night",
			kicker: "Årets saker",
			headline: "Topp 5",
			lines: [
				"Vi lette etter nummer fem, fire, tre og to.",
				"Det var bare én sak. Det har alltid bare vært én sak.",
			],
		};
	return {
		kind: "story",
		id: "top-issues",
		theme: "night",
		kicker: "Årets saker",
		headline: `Topp ${stats.topIssues.length}`,
		visual: {
			kind: "list",
			rows: runnersUp.map((issue) => ({
				rank: `#${stats.topIssues.indexOf(issue) + 1}`,
				key: issue.key,
				detail: issue.summary,
				value: `${roundHours(issue.hours)} t`,
			})),
		},
		lines: ["Og nummer én? Bla videre."],
	};
}

function topIssue(stats: WrappedStats): StoryCard {
	const issue = stats.topIssues[0];
	return {
		kind: "story",
		id: "top-issue",
		theme: "grape",
		kicker: "Årets sak",
		headline: issue?.key ?? "–",
		caption: issue?.summary,
		lines: issue
			? [
					`${hoursText(issue.hours)}, ${percent(issue.share)} av året ditt.`,
					topIssueLine(issue.share),
				]
			: ["Ingen sak stakk av med seieren i år."],
	};
}

function outro(stats: WrappedStats, generatedOn: IsoDate): OutroCard {
	const issue = stats.topIssues[0];
	return {
		kind: "outro",
		id: "outro",
		theme: "night",
		kicker: `Mitt Jira-år ${stats.year}`,
		title: personaFor(stats).name,
		facts: [
			{
				label: "Årets sak",
				value: issue?.key ?? "–",
				detail: issue?.summary,
				wide: true,
			},
			{ label: "Timer", value: roundHours(stats.totalHours) },
			{ label: "Dager", value: formatCount(stats.daysLogged) },
			{ label: "I mål", value: formatCount(stats.doneCount) },
			{ label: "Kommentarer", value: formatCount(stats.commentsWritten) },
			{ label: "Opprettet", value: formatCount(stats.created) },
			{ label: "Tildelt", value: formatCount(stats.assigned) },
		],
		asOf: `Per ${IsoDate.format(generatedOn, "d. MMMM yyyy", { locale: nb })}`,
	};
}
