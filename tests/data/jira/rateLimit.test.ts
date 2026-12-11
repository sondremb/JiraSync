import { describe, expect, test } from "vitest";
import {
	isNearLimit,
	nextQuotaState,
	quotaResetIfNearLimit,
	retryAfterSeconds,
	type JiraQuotaState,
} from "../../../src/data/jira/rateLimit";

const now = Date.parse("2026-12-10T10:20:00Z");
const topOfHour = Date.parse("2026-12-10T11:00:00Z");
const response = (status: number, headers: Record<string, string> = {}) => ({
	status,
	headers: new Headers(headers),
});

describe("quotaResetIfNearLimit", () => {
	test("is null while the quota is fine", () => {
		expect(quotaResetIfNearLimit(response(200), now)).toBeNull();
		expect(
			quotaResetIfNearLimit(
				response(200, { "X-RateLimit-NearLimit": "false" }),
				now,
			),
		).toBeNull();
	});

	test("near the limit lasts until the top of the UTC hour", () => {
		expect(
			quotaResetIfNearLimit(
				response(200, { "X-RateLimit-NearLimit": "true" }),
				now,
			),
		).toBe(topOfHour);
	});

	test("a quota 429 lasts for its Retry-After", () => {
		expect(
			quotaResetIfNearLimit(
				response(429, {
					"RateLimit-Reason": "jira-quota-global-based",
					"Retry-After": "600",
				}),
				now,
			),
		).toBe(now + 600_000);
	});

	test("a burst 429 says nothing about the quota", () => {
		expect(
			quotaResetIfNearLimit(
				response(429, {
					"RateLimit-Reason": "jira-burst-based",
					"Retry-After": "1",
				}),
				now,
			),
		).toBeNull();
	});
});

describe("nextQuotaState", () => {
	const unknown: JiraQuotaState = { kind: "unknown" };

	test("any response without a warning means ok", () => {
		expect(nextQuotaState(unknown, response(200), now)).toEqual({
			kind: "ok",
		});
		expect(nextQuotaState(unknown, response(500), now)).toEqual({
			kind: "ok",
		});
	});

	test("stays near the limit until the reset", () => {
		const near = nextQuotaState(
			unknown,
			response(200, { "X-RateLimit-NearLimit": "true" }),
			now,
		);
		expect(nextQuotaState(near, response(200), now + 60_000)).toEqual(near);
		expect(isNearLimit(near, now)).toBe(true);
		expect(isNearLimit(near, topOfHour)).toBe(false);
		expect(nextQuotaState(near, response(200), topOfHour)).toEqual({
			kind: "ok",
		});
	});
});

describe("retryAfterSeconds", () => {
	test("reads seconds or an HTTP date, and defaults to a short pause", () => {
		expect(retryAfterSeconds("12")).toBe(12);
		const now = Date.parse("2026-12-08T10:00:00Z");
		expect(retryAfterSeconds("Tue, 08 Dec 2026 10:00:30 GMT", now)).toBe(30);
		expect(retryAfterSeconds(null)).toBe(5);
		expect(retryAfterSeconds("soon")).toBe(5);
	});
});
