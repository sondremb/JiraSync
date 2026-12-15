import { safeNext } from "../safeNext";

/**
 * The query that carries `next` through the login link. Kept apart from
 * `loginHref.ts` so tests can import it without the Vite env.
 */
export function jiraLoginQuery(next: string | undefined): string {
	return `next=${encodeURIComponent(safeNext(next))}`;
}
