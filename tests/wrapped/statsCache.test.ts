import { describe, expect, test } from "vitest";
import type { IsoDate } from "../../src/date-time/IsoWeek";
import type { WrappedStats } from "../../src/wrapped/computeStats";
import {
	clearCachedStats,
	loadCachedStats,
	saveCachedStats,
	statsCacheKey,
	statsCacheVersion,
} from "../../src/wrapped/statsCache";
import type { KeyValueStorage } from "../../src/Utils/safeStorage";

const memoryStorage = (): KeyValueStorage & { items: Map<string, string> } => {
	const items = new Map<string, string>();
	return {
		items,
		getItem: (key) => items.get(key) ?? null,
		setItem: (key, value) => void items.set(key, value),
	};
};

const stats = { year: 2026, totalHours: 1500 } as WrappedStats;
const cached = { stats, generatedOn: "2026-12-08" as IsoDate };

describe("statsCacheKey", () => {
	test("holds the version, account and year", () => {
		expect(statsCacheKey("abc", 2026)).toBe(
			`wrapped:v${statsCacheVersion}:abc:2026`,
		);
		expect(statsCacheKey("abc", 2026, 7)).toBe("wrapped:v7:abc:2026");
	});
});

describe("loadCachedStats", () => {
	test("reads back what was saved for the same account and year", () => {
		const storage = memoryStorage();
		saveCachedStats(storage, "abc", cached);
		expect(loadCachedStats(storage, "abc", 2026)).toEqual(cached);
	});

	test("another account or year has nothing", () => {
		const storage = memoryStorage();
		saveCachedStats(storage, "abc", cached);
		expect(loadCachedStats(storage, "other", 2026)).toBeNull();
		expect(loadCachedStats(storage, "abc", 2025)).toBeNull();
	});

	test("an entry from an older version is ignored", () => {
		const storage = memoryStorage();
		storage.setItem(
			statsCacheKey("abc", 2026, statsCacheVersion - 1),
			JSON.stringify(cached),
		);
		expect(loadCachedStats(storage, "abc", 2026)).toBeNull();
	});

	test("broken JSON reads as nothing", () => {
		const storage = memoryStorage();
		storage.setItem(statsCacheKey("abc", 2026), "{not json");
		expect(loadCachedStats(storage, "abc", 2026)).toBeNull();
	});
});

describe("clearCachedStats", () => {
	test("the next load finds nothing", () => {
		const storage = memoryStorage();
		saveCachedStats(storage, "abc", cached);
		clearCachedStats(storage, "abc", 2026);
		expect(loadCachedStats(storage, "abc", 2026)).toBeNull();
	});
});
