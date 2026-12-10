import {
	jiraQuota,
	observedFetch,
	quotaResetIfNearLimit,
	retryAfterSeconds,
} from "../data/jira/rateLimit";

/**
 * Jira's points for one load, estimated the way Atlassian counts them for
 * OAuth apps: 1 per request plus about 1 per object returned. All JiraSync
 * users share one budget of 65,000 points an hour.
 */
export interface QuotaUsage {
	requests: number;
	points: number;
}

/** Jira's shared quota is nearly spent, or Jira asked for a longer pause than we wait for. */
export class JiraRateLimitedError extends Error {
	constructor() {
		super("Jira rate limit reached");
		this.name = "JiraRateLimitedError";
	}
}

/** Waits up to this long when Jira asks for a pause, then gives up. */
const maxRetryAfterSeconds = 20;
const maxRetries = 3;

/**
 * `fetch` for one load's Jira client. Before each request it stops if the
 * load was aborted or the shared quota is nearly spent. It counts every
 * response into `usage`. On a 429 it throws `JiraRateLimitedError` when the
 * quota is spent or the pause is too long, and otherwise waits out
 * `Retry-After` and retries.
 */
export function quotaFetch(
	usage: QuotaUsage,
	signal: AbortSignal,
	send: (request: Request) => Promise<Response> = observedFetch,
): (request: Request) => Promise<Response> {
	return async (request) => {
		let current = request;
		for (let attempt = 0; ; attempt++) {
			signal.throwIfAborted();
			if (jiraQuota.isNearLimit()) throw new JiraRateLimitedError();
			const spare = current.clone();
			const response = await send(current);
			usage.requests++;
			usage.points += 1 + (await countObjects(response));
			if (quotaResetIfNearLimit(response, Date.now()) !== null)
				throw new JiraRateLimitedError();
			if (response.status !== 429) return response;
			const wait = retryAfterSeconds(response.headers.get("Retry-After"));
			if (attempt >= maxRetries || wait > maxRetryAfterSeconds)
				throw new JiraRateLimitedError();
			await new Promise((resolve) => setTimeout(resolve, wait * 1000));
			current = spare;
		}
	};
}

/** The objects in the JSON body Atlassian would count: issues, worklogs, comments, changelogs… */
async function countObjects(response: Response): Promise<number> {
	if (!response.ok) return 0;
	try {
		return countObjectsIn(await response.clone().json());
	} catch {
		return 0;
	}
}

/** Collections whose items count as returned objects. Other arrays, like a comment's text, don't. */
const collections = new Set([
	"issues",
	"worklogs",
	"comments",
	"issueChangeLogs",
	"changeHistories",
	"values",
]);

/** Items of a top-level array or a known collection, at any depth. */
export function countObjectsIn(value: unknown, counted = true): number {
	if (Array.isArray(value))
		return (
			(counted ? value.length : 0) +
			value.reduce((n: number, item) => n + countObjectsIn(item, false), 0)
		);
	if (value !== null && typeof value === "object")
		return Object.entries(value).reduce(
			(n: number, [key, item]) =>
				n + countObjectsIn(item, collections.has(key)),
			0,
		);
	return 0;
}
