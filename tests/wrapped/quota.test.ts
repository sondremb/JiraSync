import { describe, expect, test, vi } from "vitest";
import {
	countObjectsIn,
	JiraRateLimitedError,
	quotaFetch,
	type QuotaUsage,
} from "../../src/wrapped/quota";
import { mapPooled, toInstant } from "../../src/wrapped/loadWrappedData";

// loadWrappedData's real client reads env config, which CI doesn't have.
vi.mock("../../src/data/jira/jiraclient", () => ({
	jiraClient: {},
	createJiraClient: () => ({}),
}));

describe("countObjectsIn", () => {
	test("counts issues and their comments, not the comments' text", () => {
		const body = {
			issues: [
				{
					fields: {
						comment: {
							comments: [
								{ body: { content: [{ content: [1, 2, 3] }] } },
								{ body: { content: [] } },
							],
						},
					},
				},
				{ fields: {} },
			],
		};
		expect(countObjectsIn(body)).toBe(4);
	});

	test("counts a top-level array", () => {
		expect(countObjectsIn([{ id: "1" }, { id: "2" }])).toBe(2);
	});
});

describe("toInstant", () => {
	test("reads Jira's offsets without a colon", () => {
		expect(toInstant("2026-03-02T10:15:30.000+0100")).toBe(
			"2026-03-02T09:15:30.000Z",
		);
	});

	test("reads epoch milliseconds", () => {
		expect(toInstant(Date.parse("2026-03-02T09:15:30Z"))).toBe(
			"2026-03-02T09:15:30.000Z",
		);
	});
});

const request = () => new Request("https://jira.example/rest/api/3/status");
const reply = (status: number, headers: Record<string, string> = {}) =>
	new Response(status === 200 ? "[]" : null, { status, headers });

describe("quotaFetch", () => {
	const setup = (...responses: Response[]) => {
		const usage: QuotaUsage = { requests: 0, points: 0 };
		const stop = new AbortController();
		const send = vi.fn<(request: Request) => Promise<Response>>();
		for (const response of responses) send.mockResolvedValueOnce(response);
		return { usage, stop, send, fetch: quotaFetch(usage, stop.signal, send) };
	};

	test("counts every response, and retries a short 429", async () => {
		const { usage, send, fetch } = setup(
			reply(429, {
				"Retry-After": "0",
				"RateLimit-Reason": "jira-burst-based",
			}),
			reply(200),
		);
		expect((await fetch(request())).status).toBe(200);
		expect(send).toHaveBeenCalledTimes(2);
		expect(usage.requests).toBe(2);
	});

	test("gives up at once when the quota is spent", async () => {
		const { send, fetch } = setup(
			reply(429, {
				"Retry-After": "0",
				"RateLimit-Reason": "jira-quota-global-based",
			}),
		);
		await expect(fetch(request())).rejects.toBeInstanceOf(JiraRateLimitedError);
		expect(send).toHaveBeenCalledTimes(1);
	});

	test("stops the load when Jira says the quota is nearly spent", async () => {
		const { fetch } = setup(reply(200, { "X-RateLimit-NearLimit": "true" }));
		await expect(fetch(request())).rejects.toBeInstanceOf(JiraRateLimitedError);
	});

	test("sends nothing once the load is aborted", async () => {
		const { stop, send, fetch } = setup(reply(200));
		stop.abort();
		await expect(fetch(request())).rejects.toThrow();
		expect(send).not.toHaveBeenCalled();
	});
});

describe("mapPooled", () => {
	test("starts no new calls after one fails", async () => {
		const fn = vi.fn(async (item: number) => {
			if (item === 0) throw new Error("boom");
			await new Promise((resolve) => setTimeout(resolve, 1));
			return item;
		});
		const items = Array.from({ length: 20 }, (_, index) => index);
		await expect(mapPooled(items, fn)).rejects.toThrow("boom");
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(fn.mock.calls.length).toBeLessThan(items.length);
	});
});
