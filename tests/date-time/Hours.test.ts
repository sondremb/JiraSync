import { describe, expect, test } from "vitest";
import { Hours } from "../../src/date-time/Hours";

describe("Hours.fromSeconds", () => {
	test("It converts Jira seconds to hours", () => {
		expect(Hours.fromSeconds(3600)).toBe(1);
		expect(Hours.fromSeconds(27000)).toBe(7.5);
		expect(Hours.fromSeconds(900)).toBe(0.25);
	});

	test("It keeps zero and fractions of an hour", () => {
		expect(Hours.fromSeconds(0)).toBe(0);
		expect(Hours.fromSeconds(60)).toBe(1 / 60);
	});
});

describe("Hours.sum", () => {
	test("It is zero for no values", () => {
		expect(Hours.sum([])).toBe(0);
	});

	test("It adds the values", () => {
		expect(Hours.sum([Hours.of(7.5), Hours.of(0.5), Hours.of(1)])).toBe(9);
	});

	test("It adds left to right, as a plain reduce does", () => {
		const values = [0.1, 0.2, 0.3].map(Hours.of);
		expect(Hours.sum(values)).toBe(0.1 + 0.2 + 0.3);
	});
});

describe("Hours.clamp", () => {
	test("It keeps a value between the bounds", () => {
		const [min, max] = [Hours.zero, Hours.of(7.5)];
		expect(Hours.clamp(Hours.of(-1), min, max)).toBe(0);
		expect(Hours.clamp(Hours.of(3), min, max)).toBe(3);
		expect(Hours.clamp(Hours.of(9), min, max)).toBe(7.5);
	});
});
