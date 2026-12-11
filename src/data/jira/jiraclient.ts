import { Middleware } from "openapi-fetch";
import { jiraAuthenticationContext } from "../../login/jira/authContext";
import createClient from "openapi-fetch";
import { paths } from "../../generated/jira-issues";
import { config } from "../../Utils/envUtils";
import { observedFetch } from "./rateLimit";

export const jiraBaseUrl = `https://api.atlassian.com/ex/jira/${config.jira.cloudId}`;

async function getBearerToken(): Promise<string> {
	const authResult = await jiraAuthenticationContext.getAccessToken();
	if (authResult.kind !== "authenticated") {
		throw new Error("User is not authenticated");
	}
	return `Bearer ${authResult.accessToken}`;
}

/** Signs requests, and on a 401 retries once with a fresh token through `send`. */
function authMiddleware(send: (request: Request) => Promise<Response>) {
	// Unconsumed copies of outgoing requests, so a 401 can be retried with a fresh token
	const retryableRequests = new WeakMap<Request, Request>();
	return {
		async onRequest({ request }) {
			request.headers.set("Authorization", await getBearerToken());
			retryableRequests.set(request, request.clone());
			return request;
		},
		async onResponse({ request, response }) {
			const retryRequest = retryableRequests.get(request);
			retryableRequests.delete(request);
			if (response.status !== 401 || !retryRequest) {
				return response;
			}
			// The cached token was rejected despite looking valid locally; fetch a new one and retry once
			jiraAuthenticationContext.invalidate();
			retryRequest.headers.set("Authorization", await getBearerToken());
			return send(retryRequest);
		},
	} satisfies Middleware;
}

/**
 * A signed-in Jira client whose every request, the 401 retry included, goes
 * through `send`. `send` should record quota headers, as `observedFetch` does.
 */
export function createJiraClient(
	send: (request: Request) => Promise<Response> = observedFetch,
) {
	const client = createClient<paths>({ baseUrl: jiraBaseUrl, fetch: send });
	client.use(authMiddleware(send));
	return client;
}

export type JiraClient = ReturnType<typeof createJiraClient>;

export const jiraClient = createJiraClient();
