import { IsoDate, IsoMonth, IsoWeek, formatHours } from "../date-time/IsoWeek";
import { nb } from "date-fns/locale/nb";
import type { WrappedStats } from "./computeStats";

/** The colour scheme of a card, a modifier in `Wrapped.module.css`. */
export type CardTheme =
	| "sunrise"
	| "lagoon"
	| "grape"
	| "lime"
	| "ember"
	| "night";

export interface StoryCard {
	kind: "story";
	id: string;
	theme: CardTheme;
	kicker: string;
	/** The big text: a number, a key or a name. */
	headline: string;
	/** Under the headline, smaller. */
	caption?: string;
	lines: string[];
}

export interface OutroCard {
	kind: "outro";
	id: "outro";
	theme: CardTheme;
	title: string;
	/** A `wide` fact gets a row of its own, for values too long for a tile, like issue keys. */
	facts: { label: string; value: string; wide?: boolean }[];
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

const weekdayNames = [
	"mandag",
	"tirsdag",
	"onsdag",
	"torsdag",
	"fredag",
	"lørdag",
	"søndag",
];

/** "12 minutter", "5 timer", "3 dager". */
export function formatDuration(milliseconds: number): string {
	const minutes = Math.max(1, Math.round(milliseconds / 60_000));
	if (minutes < 60) return plural(minutes, "minutt", "minutter");
	const hours = Math.round(minutes / 60);
	if (hours < 48) return plural(hours, "time", "timer");
	return plural(Math.round(hours / 24), "dag", "dager");
}

/** The ten cards, in order. Only peaks and quirks: never lows or shortfalls. */
export function wrappedCards(
	stats: WrappedStats,
	generatedOn: IsoDate,
): WrappedCard[] {
	return [
		intro(stats),
		totalHours(stats),
		topIssue(stats),
		topProject(stats),
		rhythm(stats),
		backlog(stats),
		done(stats),
		comments(stats),
		boomerang(stats),
		outro(stats, generatedOn),
	];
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
	const workdays = stats.totalHours / 7.5;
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
						workdays >= 20
							? `Det er ${formatCount(Math.round(workdays))} arbeidsdager à 7,5 timer. Hver eneste en ført.`
							: "Hver time ført, hver time talt.",
					],
	};
}

function topIssue(stats: WrappedStats): StoryCard {
	const issue = stats.topIssue;
	return {
		kind: "story",
		id: "top-issue",
		theme: "grape",
		kicker: "Årets sak",
		headline: issue?.key ?? "–",
		caption: issue?.summary,
		lines: issue
			? [
					`${hoursText(issue.hours)} på én sak.`,
					issue.hours >= 100
						? "Det er ikke en sak lenger. Det er et forhold."
						: "Dere to hadde noe spesielt.",
				]
			: ["Ingen sak stakk av med seieren i år."],
	};
}

function topProject(stats: WrappedStats): StoryCard {
	const project = stats.topProject;
	const percent = project ? Math.round(project.share * 100) : 0;
	return {
		kind: "story",
		id: "top-project",
		theme: "lime",
		kicker: "Hjemmebane",
		headline: project?.name ?? "–",
		caption: project
			? `${project.key} · ${percent} % av timene dine`
			: undefined,
		lines: project
			? [
					percent >= 90
						? "Trofast. Du vet hvor du hører hjemme."
						: `${hoursText(project.hours)} her, og så var du innom ${plural(stats.projectCount - 1, "prosjekt", "prosjekter")} til.`,
				]
			: ["Hjemmebanen venter fortsatt på deg."],
	};
}

function rhythm(stats: WrappedStats): StoryCard {
	const lines: string[] = [];
	if (stats.busiestMonth) {
		lines.push(
			`Travleste måned: ${IsoMonth.name(stats.busiestMonth.month)}, med ${hoursText(stats.busiestMonth.hours)}.`,
		);
	}
	if (stats.favouriteWeekday) {
		lines.push(
			`Favorittdag: ${weekdayNames[stats.favouriteWeekday.weekday - 1]}.`,
		);
	}
	if (stats.saturdays > 0) {
		lines.push(
			`Du førte timer på ${plural(stats.saturdays, "lørdag", "lørdager")}. Vi sier ingenting.`,
		);
	}
	if (stats.sundays > 0) {
		lines.push(
			`Og ${plural(stats.sundays, "søndag", "søndager")}. Vi sier fortsatt ingenting.`,
		);
	}
	if (stats.latestStart && lateHour(stats.latestStart.time)) {
		lines.push(
			`Seneste start: kl. ${stats.latestStart.time} på ${stats.latestStart.issueKey}. Inspirasjonen kommer når den kommer.`,
		);
	}
	const week = stats.busiestWeek;
	return {
		kind: "story",
		id: "rhythm",
		theme: "ember",
		kicker: "Årets råeste uke",
		headline: week ? `Uke ${IsoWeek.toParts(week.week).week}` : "–",
		caption: week
			? `${hoursText(week.hours)} · ${IsoWeek.formatRange(week.week)}${week.hours >= 45 ? ". Hvem trenger søvn?" : ""}`
			: undefined,
		lines,
	};
}

/** From 18:00, or in the small hours. */
function lateHour(time: string): boolean {
	const hour = Number(time.slice(0, 2));
	return hour >= 18 || hour < 5;
}

function backlog(stats: WrappedStats): StoryCard {
	const { created, assigned } = stats;
	return {
		kind: "story",
		id: "backlog",
		theme: "night",
		kicker: "Du mot backloggen",
		headline: `${formatCount(created)} – ${formatCount(assigned)}`,
		caption: "opprettet av deg – tildelt deg",
		lines: [backlogLine(created, assigned)],
	};
}

/** The backlog card's verdict, from how created compares with assigned. */
export function backlogLine(created: number, assigned: number): string {
	if (created === 0 && assigned === 0)
		return "Backloggen og du holdt en respektfull avstand i år.";
	if (created === 0)
		return `Null opprettet, ${formatCount(assigned)} tildelt. Sakene finner deg, ikke omvendt.`;
	if (assigned === 0)
		return "Du lager saker, andre tar dem. Ren produktledelse.";
	if (assigned >= created * 3)
		return "Backloggen har funnet favoritten sin, og det er deg.";
	if (created >= assigned * 3)
		return "Idémaskin! Du fyller backloggen raskere enn noen rekker å tømme den.";
	return "Du gir og du tar. Backloggen er i balanse.";
}

function done(stats: WrappedStats): StoryCard {
	const fastest = stats.fastestDone;
	return {
		kind: "story",
		id: "done",
		theme: "lagoon",
		kicker: "Flyttet til Done",
		headline: formatCount(stats.doneCount),
		caption: stats.doneCount === 1 ? "sak" : "saker",
		lines: fastest
			? [
					`Raskest: ${fastest.key} gikk fra In Progress til Done på ${formatDuration(fastest.milliseconds)}.`,
					fastest.milliseconds < 3600_000
						? "Blunket du, gikk du glipp av den."
						: "Effektivt.",
				]
			: stats.doneCount === 0
				? ["Andre fikk æren av å dra kortene i mål. Raust av deg."]
				: ["Rett i mål, uten omveier."],
	};
}

function comments(stats: WrappedStats): StoryCard {
	const discussed = stats.mostDiscussed;
	return {
		kind: "story",
		id: "comments",
		theme: "grape",
		kicker: "Du hadde mye på hjertet",
		headline: formatCount(stats.commentsWritten),
		caption: stats.commentsWritten === 1 ? "kommentar" : "kommentarer",
		lines: discussed
			? [
					`Mest snakk om: ${discussed.key}, ${discussed.summary}.`,
					`${plural(discussed.comments, "kommentar", "kommentarer")} i år. Noen hadde meninger.`,
				]
			: ["Du lar koden snakke for seg."],
	};
}

function boomerang(stats: WrappedStats): StoryCard {
	const issue = stats.boomerang;
	return {
		kind: "story",
		id: "boomerang",
		theme: "sunrise",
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

function outro(stats: WrappedStats, generatedOn: IsoDate): OutroCard {
	return {
		kind: "outro",
		id: "outro",
		theme: "night",
		title: `Mitt Jira-år ${stats.year}`,
		facts: [
			{ label: "Årets sak", value: stats.topIssue?.key ?? "–", wide: true },
			{ label: "Timer", value: roundHours(stats.totalHours) },
			{ label: "Hjemmebane", value: stats.topProject?.key ?? "–" },
			{
				label: "Råeste uke",
				value: stats.busiestWeek
					? `${roundHours(stats.busiestWeek.hours)} t`
					: "–",
			},
			{ label: "Til Done", value: formatCount(stats.doneCount) },
			{ label: "Kommentarer", value: formatCount(stats.commentsWritten) },
		],
		asOf: `Per ${IsoDate.format(generatedOn, "d. MMMM yyyy", { locale: nb })}`,
	};
}
