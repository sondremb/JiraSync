import { describe, expect, test } from "vitest";
import { countObjectsIn, retryAfterSeconds } from "../../src/wrapped/quota";
import { toInstant } from "../../src/wrapped/loadWrappedData";

describe("retryAfterSeconds", () => {
	test("reads seconds or an HTTP date, and defaults to a short pause", () => {
		expect(retryAfterSeconds("12")).toBe(12);
		const now = Date.parse("2026-12-08T10:00:00Z");
		expect(retryAfterSeconds("Tue, 08 Dec 2026 10:00:30 GMT", now)).toBe(30);
		expect(retryAfterSeconds(null)).toBe(5);
		expect(retryAfterSeconds("soon")).toBe(5);
	});
});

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
