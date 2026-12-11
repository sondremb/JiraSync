import { describe, expect, test } from "vitest";
import { jiraLoginQuery } from "../../src/login/jira/loginQuery";
import { loginSearch } from "../../src/login/requireAuth";

describe("loginSearch", () => {
	test("leaves next out for /", () => {
		expect(loginSearch("/")).toEqual({});
	});

	test("carries the path, query and hash of any other page", () => {
		expect(loginSearch("/policy/abc/edit?x=1#y")).toEqual({
			next: "/policy/abc/edit?x=1#y",
		});
	});
});

describe("jiraLoginQuery", () => {
	test("encodes next", () => {
		expect(jiraLoginQuery("/policy/new?x=1&y=2")).toBe(
			"next=%2Fpolicy%2Fnew%3Fx%3D1%26y%3D2",
		);
	});

	test.each([undefined, "//evil.com", "/.netlify/functions/x"])(
		"sends %s to /",
		(next) => {
			expect(jiraLoginQuery(next)).toBe("next=%2F");
		},
	);
});
