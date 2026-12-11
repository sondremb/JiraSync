import { describe, expect, test } from "vitest";
import { buildJiraLoginHref } from "../../src/login/jira/loginHref";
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

describe("buildJiraLoginHref", () => {
	test("starts jira-auth-init with an encoded next", () => {
		expect(buildJiraLoginHref("/policy/new?x=1&y=2", false)).toBe(
			"/.netlify/functions/jira-auth-init?next=%2Fpolicy%2Fnew%3Fx%3D1%26y%3D2",
		);
	});

	test("goes to the fake entry page against the fake backend", () => {
		expect(buildJiraLoginHref("/policy/new", true)).toBe(
			"/__fake?login&next=%2Fpolicy%2Fnew",
		);
	});

	test.each([undefined, "//evil.com"])("sends %s to /", (next) => {
		expect(buildJiraLoginHref(next, false)).toBe(
			"/.netlify/functions/jira-auth-init?next=%2F",
		);
	});
});
