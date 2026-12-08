import type { Middleware } from "openapi-fetch";

/**
 * Jira's points for one load, estimated the way Atlassian counts them for
 * OAuth apps: 1 per request plus about 1 per object returned. All JiraSync
 * users share one budget of 65,000 points an hour.
 */
export interface QuotaUsage {
	requests: number;
	points: number;
}

/** Jira answered 429 and asked for a longer pause than we wait for. */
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
 * Middleware for the Jira client during one load: counts requests and
 * estimated points into `usage`, and on 429 waits out `Retry-After` and
 * retries, or throws `JiraRateLimitedError` when the pause is too long.
 */
export function quotaMiddleware(usage: QuotaUsage): Middleware {
	const copies = new WeakMap<Request, Request>();
	return {
		onRequest({ request }) {
			copies.set(request, request.clone());
			return request;
		},
		async onResponse({ request, response }) {
			let current = response;
			for (let attempt = 0; ; attempt++) {
				usage.requests++;
				usage.points += 1 + (await countObjects(current));
				if (current.status !== 429) return current;
				const wait = retryAfterSeconds(current.headers.get("Retry-After"));
				const copy = copies.get(request);
				if (attempt >= maxRetries || wait > maxRetryAfterSeconds || !copy)
					throw new JiraRateLimitedError();
				await new Promise((resolve) => setTimeout(resolve, wait * 1000));
				current = await fetch(copy.clone());
			}
		},
	};
}

/** `Retry-After` in seconds, from a number or an HTTP date. Missing means a short pause. */
export function retryAfterSeconds(
	header: string | null,
	now = Date.now(),
): number {
	if (header === null) return 5;
	const seconds = Number(header);
	if (Number.isFinite(seconds)) return Math.max(0, seconds);
	const date = Date.parse(header);
	return Number.isNaN(date) ? 5 : Math.max(0, (date - now) / 1000);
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
