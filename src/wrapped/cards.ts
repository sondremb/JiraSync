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
export type CardVisual =
	| {
			kind: "bars";
			/** `height` is 0–1, of the tallest bar. */
			bars: {
				label: string;
				text: string;
				height: number;
				highlight: boolean;
			}[];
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

const weekdayNames = [
	"mandag",
	"tirsdag",
	"onsdag",
	"torsdag",
	"fredag",
	"lørdag",
	"søndag",
];
const weekdayShort = ["Ma", "Ti", "On", "To", "Fr", "Lø", "Sø"];
const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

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
			`Nok til å se Ringenes herre, forlenget utgave, ${n} ganger. Med rulletekst.`,
	},
	{
		// NRK's slow TV from 2011: 134 hours and 42 minutes.
		hours: 134.7,
		line: (n) =>
			`Eller «Hurtigruten minutt for minutt» ${n} ganger. Bergen–Kirkenes, om og om igjen.`,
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

/** The weekday with the highest average, as an ISO weekday (1 = Monday). */
export function favouriteWeekday(weekdays: WeekdayHours[]): number | null {
	let best: { weekday: number; average: number } | null = null;
	for (const [index, day] of weekdays.entries()) {
		const value = average(day);
		if (value !== null && (best === null || value > best.average))
			best = { weekday: index + 1, average: value };
	}
	return best?.weekday ?? null;
}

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
		week(stats),
		afterHours(stats),
		persona(stats),
		done(stats),
		comments(stats),
		awayGame(stats),
		boomerang(stats),
		topIssues(stats),
		topIssue(stats),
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
			"Timer, saker, kommentarer og en og annen bumerang.",
			"Bla nedover. Vi har talt alt.",
		],
	};
}

function totalHours(stats: WrappedStats): StoryCard {
	const unit = hoursUnitLine(stats.totalHours);
	const onlyProject = stats.projects.length === 1 ? stats.projects[0] : null;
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
						`Fordelt på ${plural(stats.daysLogged, "dag", "dager")}.`,
						...(unit ? [unit] : []),
						...(onlyProject ? [`Alt sammen i ${onlyProject.name}.`] : []),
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
		lines: top.share >= 0.9 ? ["Trofast, med en og annen avstikker."] : [],
	};
}

function week(stats: WrappedStats): StoryCard {
	const favourite = favouriteWeekday(stats.weekdays);
	const averages = stats.weekdays.map((day) =>
		day.days > 0 ? day.hours / day.days : 0,
	);
	const tallest = Math.max(...averages);
	const friday = fridayLine(stats.weekdays);
	const busiest = [
		stats.busiestWeek &&
			`uke ${IsoWeek.toParts(stats.busiestWeek.week).week} (${hoursText(stats.busiestWeek.hours)})`,
		stats.busiestMonth && IsoMonth.name(stats.busiestMonth.month),
	];
	return {
		kind: "story",
		id: "week",
		theme: "ember",
		kicker: "Uka di",
		headline: favourite ? capitalize(weekdayNames[favourite - 1]) : "–",
		caption: favourite
			? `${formatAverage(averages[favourite - 1])} timer i snitt. Favorittdagen.`
			: undefined,
		visual:
			tallest > 0
				? {
						kind: "bars",
						bars: averages.map((value, index) => ({
							label: weekdayShort[index],
							text: value > 0 ? formatAverage(value) : "",
							height: value / tallest,
							highlight: index + 1 === favourite,
						})),
					}
				: undefined,
		lines: [
			...(friday ? [friday] : []),
			...(busiest[0] && busiest[1]
				? [`Travleste uke: ${busiest[0]}. Travleste måned: ${busiest[1]}.`]
				: []),
		],
	};
}

/** From 18:00, or in the small hours. */
function lateHour(time: string): boolean {
	const hour = Number(time.slice(0, 2));
	return hour >= 18 || hour < 5;
}

/** Only with a weekend day or a late start to show. */
function afterHours(stats: WrappedStats): StoryCard | null {
	const saturdays = stats.weekdays[5].days;
	const sundays = stats.weekdays[6].days;
	const late =
		stats.latestStart && lateHour(stats.latestStart.time)
			? stats.latestStart
			: null;
	if (saturdays === 0 && sundays === 0 && !late) return null;
	return {
		kind: "story",
		id: "after-hours",
		theme: "night",
		kicker: "Etter stengetid",
		headline: "Vi så det.",
		visual: {
			kind: "facts",
			facts: [
				...(saturdays > 0
					? [{ label: "Lørdager", value: formatCount(saturdays) }]
					: []),
				...(sundays > 0
					? [{ label: "Søndager", value: formatCount(sundays) }]
					: []),
				...(late ? [{ label: "Seneste start", value: late.time }] : []),
			],
		},
		lines: [
			late
				? `Kl. ${late.time} på ${late.issueKey}. Inspirasjonen kommer når den kommer.`
				: "Vi sier ingenting.",
		],
	};
}

function persona(stats: WrappedStats): StoryCard {
	const { name, line } = personaFor(stats);
	return {
		kind: "story",
		id: "persona",
		theme: "grape",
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

function boomerang(stats: WrappedStats): StoryCard {
	const issue = stats.boomerang;
	return {
		kind: "story",
		id: "boomerang",
		theme: "ember",
		kicker: "Årets bumerang",
		headline: issue?.key ?? "Ingen",
		caption: issue?.summary,
		lines: issue
			? [
					`Ferdig. Og så ikke. ${issue.reopened === 1 ? "Åpnet igjen én gang" : `Åpnet igjen ${formatCount(issue.reopened)} ganger`}.`,
					"Noen saker vil bare ikke slippe taket.",
				]
			: ["Det som ble ferdig, forble ferdig. Imponerende."],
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
