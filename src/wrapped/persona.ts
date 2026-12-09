import type { WrappedStats } from "./computeStats";

export interface Persona {
	name: string;
	line: string;
}

/** Comments in the year above which someone also talks, not just ships. */
const talkativeComments = 60;

/**
 * The employee's Jira personality, from how many issues they created against
 * how many were assigned to them, and how much they commented. The first
 * matching rule wins. The thresholds come from four colleagues' 2026: a team
 * lead (creates more than assigned, comments a lot), a designer (creates more
 * than assigned), a junior developer (assigned far more than created) and a
 * tech lead (assigned far more, but comments a lot).
 */
export function personaFor(
	stats: Pick<WrappedStats, "created" | "assigned" | "commentsWritten">,
): Persona {
	const { created, assigned, commentsWritten } = stats;
	if (created === 0 && assigned === 0)
		return {
			name: "Observatøren",
			line: "Du så alt og rørte ingenting. Backloggen respekterer det.",
		};
	if (created >= assigned * 2)
		return {
			name: "Kapteinen",
			line: "Du fyller backloggen og peker ut retningen. Andre ror.",
		};
	if (created > assigned)
		return {
			name: "Idémakeren",
			line: "Du ser hva som burde vært gjort, og skriver det ned. Noen må jo.",
		};
	if (assigned >= created * 2 && commentsWritten < talkativeComments)
		return {
			name: "Maskinen",
			line: "Saker inn, saker ut. Du snakker ikke om det, du gjør det.",
		};
	return {
		name: "Allrounderen",
		line: "Du lager saker, tar saker og har meninger om resten.",
	};
}
