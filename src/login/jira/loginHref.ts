import { isFakeBackend } from "../../Utils/envUtils";
import { safeNext } from "../safeNext";
import { jiraAuthPaths } from "./authPaths";

/**
 * Where "Logg inn" goes, carrying the page to return to after the login. The
 * fake backend can't intercept the navigation to `jira-auth-init`, so in fake
 * mode the dev-only entry page logs back in.
 */
export function jiraLoginHref(next: string | undefined): string {
	return buildJiraLoginHref(next, isFakeBackend);
}

export function buildJiraLoginHref(
	next: string | undefined,
	fake: boolean,
): string {
	const query = `next=${encodeURIComponent(safeNext(next))}`;
	return fake ? `/__fake?login&${query}` : `${jiraAuthPaths.init}?${query}`;
}
