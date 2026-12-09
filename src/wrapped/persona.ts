import type { CardTheme } from "./cards";
import type { WrappedStats } from "./computeStats";
import { formatAverage, formatCount, percent, plural } from "./format";

/** A trait the employee has, and the numbers that show it. */
export interface Trait {
	name: string;
	/** The name with soft hyphens at its joints, for headlines on a phone: "Mandags\u00admagikeren". */
	hyphenated?: string;
	emoji: string;
	/** "62 % av kommentarene dine var på bortebane" */
	evidence: string;
}

/** The employee's Jira personality, with the other traits they have. */
export interface Persona extends Trait {
	line: string;
	theme: CardTheme;
	/** Every other trait that matched: personas first, in priority order, then moments. */
	traits: Trait[];
}

type PersonaRule = Omit<Persona, "evidence" | "traits"> & {
	/** The evidence when the employee has the trait, otherwise null. */
	evidence: (stats: WrappedStats) => string | null;
};
type MomentRule = Omit<Trait, "evidence"> & {
	evidence: (stats: WrappedStats) => string | null;
};

/** Fewer days logged than this are too few for a rate per day. */
const minDaysForRate = 20;
/** Fewer issues created than this are too few for a created-to-assigned ratio. */
const minCreated = 10;
const captainRatio = 2;
/** Away-game comments: at least this share of all, and at least this many. */
const diplomatShare = 0.2;
const minAwayComments = 10;
/** Status changes per issue finished, and at least this many in all. */
const conductorMovesPerDone = 50;
const minConductorMoves = 100;
const debaterCommentsPerDay = 0.5;
const mondayMagicShare = 0.5;
const weekendWarriorDays = 8;
const machineAssignedPerDay = 1.5;
/** A logging at this hour or later, or before 05:00, makes a night owl. */
const nightOwlHour = 23;
const longHaulDays = 100;
const monogamyShare = 0.85;

/** Per day logged, or null with too few days for a rate. */
const perDay = (count: number, { daysLogged }: WrappedStats) =>
	daysLogged >= minDaysForRate ? count / daysLogged : null;

const createdVsAssigned = ({ created, assigned }: WrappedStats) =>
	`${plural(created, "sak", "saker")} opprettet, ${formatCount(assigned)} tildelt`;

const weekendDays = ({ weekdays }: WrappedStats) =>
	weekdays[5].days + weekdays[6].days;

/**
 * The personas in priority order, rarest and most telling first: the first
 * one the employee matches is theirs. Rates are per day logged, so a
 * part-timer or someone who started in the autumn is judged on their days.
 * The thresholds come from twelve colleagues' 2026, which spread over eight
 * personas. Only habits over the year count here, never a single moment.
 */
const personaRules: PersonaRule[] = [
	{
		name: "Kapteinen",
		emoji: "🧭",
		theme: "ember",
		line: "Du fyller backloggen og peker ut retningen. Andre ror.",
		evidence: (stats) =>
			stats.created >= minCreated &&
			stats.created >= stats.assigned * captainRatio
				? createdVsAssigned(stats)
				: null,
	},
	{
		name: "Diplomaten",
		emoji: "🤝",
		theme: "lime",
		line: "Du dukker opp i andres prosjekter med gode råd. Ingen timer, bare godvilje.",
		evidence: ({ awayGame, commentsWritten }) =>
			awayGame.comments >= minAwayComments &&
			awayGame.comments >= commentsWritten * diplomatShare
				? `${percent(awayGame.comments / commentsWritten)} av kommentarene dine var på bortebane`
				: null,
	},
	{
		name: "Dirigenten",
		emoji: "🎼",
		theme: "grape",
		line: "Du flytter saker over brettet som andre slår takten. Standupen går ikke uten deg.",
		evidence: ({ cardio: { moves }, doneCount }) =>
			moves >= minConductorMoves &&
			moves >= Math.max(1, doneCount) * conductorMovesPerDone
				? doneCount > 0
					? `${plural(moves, "statusendring", "statusendringer")}, ${formatCount(Math.round(moves / doneCount))} per sak du fikk i mål`
					: plural(moves, "statusendring", "statusendringer")
				: null,
	},
	{
		name: "Debattanten",
		emoji: "🎙️",
		theme: "ember",
		line: "Ingen sak er ferdig før du har sagt ditt. Og det er like greit.",
		evidence: (stats) => {
			const rate = perDay(stats.commentsWritten, stats);
			return rate !== null && rate >= debaterCommentsPerDay
				? `${plural(stats.commentsWritten, "kommentar", "kommentarer")}, ${formatAverage(rate)} per arbeidsdag`
				: null;
		},
	},
	{
		name: "Mandagsmagikeren",
		hyphenated: "Mandags\u00admagikeren",
		emoji: "🪄",
		theme: "sunrise",
		line: "Uka skjer. Så kommer mandag, og plutselig stemmer alt.",
		evidence: ({ mondayMorningShare }) =>
			mondayMorningShare >= mondayMagicShare
				? `${percent(mondayMorningShare)} av timene ble ført mandag morgen`
				: null,
	},
	{
		name: "Helgekrigeren",
		hyphenated: "Helge\u00adkrigeren",
		emoji: "⚔️",
		theme: "grape",
		line: "Kalenderen sa helg. Jira sa noe annet.",
		evidence: (stats) => {
			const days = weekendDays(stats);
			return days >= weekendWarriorDays
				? `${plural(days, "helgedag", "helgedager")} med timer`
				: null;
		},
	},
	{
		name: "Idémakeren",
		emoji: "💡",
		theme: "lime",
		line: "Du ser hva som burde vært gjort, og skriver det ned. Noen må jo.",
		// Up to where Kapteinen starts: the two are one scale.
		evidence: (stats) =>
			stats.created >= minCreated &&
			stats.created > stats.assigned &&
			stats.created < stats.assigned * captainRatio
				? createdVsAssigned(stats)
				: null,
	},
	{
		name: "Maskinen",
		emoji: "⚙️",
		theme: "lagoon",
		line: "Saker inn, saker ut. Du snakker ikke om det, du gjør det.",
		evidence: (stats) => {
			const rate = perDay(stats.assigned, stats);
			return rate !== null && rate >= machineAssignedPerDay
				? `${plural(stats.assigned, "sak", "saker")} tildelt, ${formatAverage(rate)} per arbeidsdag`
				: null;
		},
	},
];

/** Single moments, not habits: listed with the other traits, never the persona. */
const momentRules: MomentRule[] = [
	{
		name: "Nattugla",
		emoji: "🦉",
		evidence: ({ latestLogging }) => {
			if (!latestLogging) return null;
			const hour = Number(latestLogging.time.slice(0, 2));
			return hour >= nightOwlHour || hour < 5
				? `Førte timer kl. ${latestLogging.time}`
				: null;
		},
	},
	{
		name: "Langdistansen",
		emoji: "🏃",
		evidence: ({ longHaul }) =>
			longHaul && longHaul.days >= longHaulDays
				? `${plural(longHaul.days, "dag", "dager")} mellom to økter på ${longHaul.key}`
				: null,
	},
	{
		name: "Monogamisten",
		emoji: "💍",
		evidence: ({ topIssues: [top] }) =>
			top && top.share >= monogamyShare
				? `${percent(top.share)} av timene på ${top.key}`
				: null,
	},
];

const observer: Omit<Persona, "traits"> = {
	name: "Observatøren",
	emoji: "🔭",
	theme: "lagoon",
	line: "Du så alt og rørte ingenting. Backloggen respekterer det.",
	evidence: "0 opprettet · 0 tildelt",
};

const allRounder = (stats: WrappedStats): Omit<Persona, "traits"> => ({
	name: "Allrounderen",
	emoji: "🧰",
	theme: "sunrise",
	line: "Du lager saker, tar saker og har meninger om resten.",
	evidence: `${formatCount(stats.created)} opprettet · ${formatCount(stats.assigned)} tildelt · ${plural(stats.commentsWritten, "kommentar", "kommentarer")}`,
});

/**
 * The employee's persona: Observatøren with nothing created or assigned,
 * otherwise the first persona rule they match, or Allrounderen. The other
 * matches come along as traits.
 */
export function personaFor(stats: WrappedStats): Persona {
	const matched = <
		Rule extends { evidence: (s: WrappedStats) => string | null },
	>(
		rules: Rule[],
	) =>
		rules.flatMap((rule) => {
			const evidence = rule.evidence(stats);
			return evidence === null ? [] : [{ ...rule, evidence }];
		});
	const toTrait = ({ name, emoji, evidence }: Trait): Trait => ({
		name,
		emoji,
		evidence,
	});
	const personas = matched(personaRules);
	const moments = matched(momentRules).map(toTrait);

	if (stats.created === 0 && stats.assigned === 0)
		return { ...observer, traits: [...personas.map(toTrait), ...moments] };
	const [main = allRounder(stats), ...others] = personas;
	return { ...main, traits: [...others.map(toTrait), ...moments] };
}
