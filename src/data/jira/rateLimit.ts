import { useSyncExternalStore } from "react";

/**
 * What Jira's responses say about the hourly points quota that every
 * JiraSync user shares (see
 * https://developer.atlassian.com/cloud/jira/platform/rate-limiting/). Once
 * it runs out, every Jira request fails until the top of the hour, so
 * optional work like Jira Wrapped stays away when it is nearly spent.
 *
 * `unknown` until a Jira response has arrived. `nearLimit` from the first
 * response that says under 20% is left (`X-RateLimit-NearLimit`), or a 429
 * for the quota, until the quota resets.
 */
export type JiraQuotaState =
	| { kind: "unknown" }
	| { kind: "ok" }
	| { kind: "nearLimit"; until: number };

/** The parts of a response the quota headers are read from. */
interface ResponseLike {
	status: number;
	headers: Headers;
}

const hourMs = 3_600_000;

/** The quota resets at the top of each UTC hour. */
const nextHour = (now: number) => (Math.floor(now / hourMs) + 1) * hourMs;

/** When the quota resets, if `response` says it is nearly or fully spent, else null. */
export function quotaResetIfNearLimit(
	response: ResponseLike,
	now: number,
): number | null {
	const headers = response.headers;
	if (
		response.status === 429 &&
		headers.get("RateLimit-Reason")?.startsWith("jira-quota")
	) {
		const retryAfter = headers.get("Retry-After");
		if (retryAfter !== null)
			return now + retryAfterSeconds(retryAfter, now) * 1000;
		const reset = Date.parse(headers.get("X-RateLimit-Reset") ?? "");
		return Number.isNaN(reset) ? nextHour(now) : reset;
	}
	if (headers.get("X-RateLimit-NearLimit")?.toLowerCase() === "true")
		return nextHour(now);
	return null;
}

/** The state after `response`. Near the limit stays so until the reset, whatever comes in between. */
export function nextQuotaState(
	state: JiraQuotaState,
	response: ResponseLike,
	now: number,
): JiraQuotaState {
	const until = Math.max(
		quotaResetIfNearLimit(response, now) ?? 0,
		isNearLimit(state, now) && state.kind === "nearLimit" ? state.until : 0,
	);
	return until > 0 ? { kind: "nearLimit", until } : { kind: "ok" };
}

export function isNearLimit(state: JiraQuotaState, now: number): boolean {
	return state.kind === "nearLimit" && now < state.until;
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

let state: JiraQuotaState = { kind: "unknown" };
const listeners = new Set<() => void>();

/** The quota state this browser has seen, from every Jira response. */
export const jiraQuota = {
	get: (): JiraQuotaState => state,
	isNearLimit: () => isNearLimit(state, Date.now()),
	record(response: ResponseLike) {
		const next = nextQuotaState(state, response, Date.now());
		const same =
			next.kind === state.kind &&
			(next.kind !== "nearLimit" ||
				(state.kind === "nearLimit" && next.until === state.until));
		if (same) return;
		state = next;
		for (const listener of listeners) listener();
	},
	subscribe(listener: () => void) {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	},
};

/**
 * `fetch` for Jira clients: records each response's quota headers. Looks up
 * `globalThis.fetch` per call, so the fake backend's interception applies.
 */
export async function observedFetch(request: Request): Promise<Response> {
	const response = await globalThis.fetch(request);
	jiraQuota.record(response);
	return response;
}

export function useJiraQuota(): JiraQuotaState {
	return useSyncExternalStore(jiraQuota.subscribe, jiraQuota.get);
}
