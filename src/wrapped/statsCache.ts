import type { IsoDate } from "../date-time/IsoWeek";
import type { KeyValueStorage } from "../Utils/safeStorage";
import type { WrappedStats } from "./computeStats";
import type { QuotaUsage } from "./quota";

/**
 * Bump when `WrappedStats` or how it is computed changes: entries under the
 * old version are then never read again.
 */
export const statsCacheVersion = 6;

/** The finished stats and the day they were computed on. */
export interface CachedStats {
	stats: WrappedStats;
	generatedOn: IsoDate;
	/** What the load behind the stats cost, for the debug overlay. */
	usage?: QuotaUsage;
}

export function statsCacheKey(
	accountId: string,
	year: number,
	version = statsCacheVersion,
): string {
	return `wrapped:v${version}:${accountId}:${year}`;
}

export function loadCachedStats(
	storage: KeyValueStorage,
	accountId: string,
	year: number,
): CachedStats | null {
	try {
		const text = storage.getItem(statsCacheKey(accountId, year));
		if (text === null) return null;
		const parsed = JSON.parse(text) as Partial<CachedStats>;
		if (parsed.stats?.year !== year || typeof parsed.generatedOn !== "string")
			return null;
		return parsed as CachedStats;
	} catch {
		return null;
	}
}

export function saveCachedStats(
	storage: KeyValueStorage,
	accountId: string,
	cached: CachedStats,
) {
	try {
		storage.setItem(
			statsCacheKey(accountId, cached.stats.year),
			JSON.stringify(cached),
		);
	} catch {
		// Storage full or blocked: the stats are computed again next visit.
	}
}

/** Forgets the stats, so the next visit computes them again. */
export function clearCachedStats(
	storage: KeyValueStorage,
	accountId: string,
	year: number,
) {
	try {
		// KeyValueStorage has no removeItem; an empty entry reads as nothing.
		storage.setItem(statsCacheKey(accountId, year), "");
	} catch {
		// Blocked storage: nothing was cached either.
	}
}
