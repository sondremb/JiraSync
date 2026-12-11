import { describe, expect, test } from "vitest";
import {
	parseLoginFlow,
	serializeLoginFlow,
} from "../../src/backend/loginFlow";

describe("login flow cookie", () => {
	test("round-trips the code verifier and the page to return to", () => {
		const flow = { codeVerifier: "abc", next: "/policy/new?from=x#y" };
		expect(parseLoginFlow(serializeLoginFlow(flow))).toEqual(flow);
	});

	test("checks next again when reading it back", () => {
		const value = serializeLoginFlow({
			codeVerifier: "abc",
			next: "//evil.com",
		});
		expect(parseLoginFlow(value)).toEqual({ codeVerifier: "abc", next: "/" });
	});

	test.each([
		["missing", undefined],
		["not JSON", "abc"],
		["not an object", "42"],
		["null", "null"],
		["wrong field types", '{"codeVerifier":1,"next":2}'],
	])("a %s cookie gives no verifier and /", (_, value) => {
		expect(parseLoginFlow(value)).toEqual({
			codeVerifier: undefined,
			next: "/",
		});
	});
});
