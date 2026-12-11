import { describe, expect, test } from "vitest";
import { safeNext } from "../../src/login/safeNext";

describe("safeNext", () => {
	test.each([
		"/policy/new",
		"/policy/abc/edit?x=1#y",
		"/?week=2026-W40",
		"/",
		"/loginhelp",
		"/policy/new?from=/login",
	])("keeps the same-origin path %s", (next) => {
		expect(safeNext(next)).toBe(next);
	});

	test.each([
		["missing", undefined],
		["null", null],
		["empty", ""],
		["protocol-relative", "//evil.com"],
		["backslash", "/\\evil.com"],
		["absolute URL", "https://evil.com"],
		["javascript: URL", "javascript:alert(1)"],
		["no leading slash", "policy/new"],
		["tab after the slash", "/\t/evil.com"],
		["newline after the slash", "/\n/evil.com"],
		["Netlify function", "/.netlify/functions/jira-auth-logout"],
		[
			"Netlify function via a dot segment",
			"/./.netlify/functions/jira-auth-init",
		],
		[
			"Netlify function via a parent segment",
			"/policy/../.netlify/functions/x",
		],
		["percent-encoded Netlify function", "/%2Enetlify/functions/x"],
		["upper-case Netlify function", "/.NETLIFY/functions/x"],
		["login page", "/login"],
		["login page with a query", "/login?next=/policy/new"],
		["malformed percent-encoding", "/%E0%A4%A"],
	])("falls back to / for %s", (_, next) => {
		expect(safeNext(next)).toBe("/");
	});
});
