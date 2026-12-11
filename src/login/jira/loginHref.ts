import { isFakeBackend } from "../../Utils/envUtils";
import { jiraAuthPaths } from "./authPaths";
import { jiraLoginQuery } from "./loginQuery";

/**
 * Where "Logg inn" goes, carrying the page to return to after the login. The
 * fake backend can't intercept the navigation to `jira-auth-init`, so in fake
 * mode the dev-only entry page logs back in. The fake branch must stay behind
 * `isFakeBackend` here, so the production build strips it.
 */
export function jiraLoginHref(next: string | undefined): string {
	const query = jiraLoginQuery(next);
	return isFakeBackend
		? `/__fake?login&${query}`
		: `${jiraAuthPaths.init}?${query}`;
}
