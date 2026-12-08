import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { IsoDate } from "../date-time/IsoWeek";
import { loadAccountId } from "../data/jira/loadAccountId";
import { isFakeBackend } from "../Utils/envUtils";
import { getSafeStorage } from "../Utils/safeStorage";
import { computeStats } from "./computeStats";
import { loadWrappedData, type LoadStep } from "./loadWrappedData";
import type { QuotaUsage } from "./quota";
import type { WrappedRaw } from "./raw";
import { readRawCache, writeRawCache } from "./rawCache";
import {
	loadCachedStats,
	saveCachedStats,
	type CachedStats,
} from "./statsCache";

/** In dev against real Jira, raw data is cached in IndexedDB to spare the quota. */
const useRawCache = import.meta.env.DEV && !isFakeBackend;

export interface WrappedResult extends CachedStats {
	accountId: string;
}

/**
 * The year's stats: from localStorage if computed before, otherwise loaded
 * from Jira once (no retries, no refetching, since every load spends the
 * shared quota) and saved.
 */
export function useWrapped(year: number) {
	const [step, setStep] = useState<LoadStep | null>(null);
	const query = useQuery({
		queryKey: ["wrapped", year],
		staleTime: Infinity,
		gcTime: Infinity,
		retry: false,
		refetchOnWindowFocus: false,
		queryFn: async (): Promise<WrappedResult> => {
			const accountId = await loadAccountId();
			const storage = getSafeStorage();
			const cached = loadCachedStats(storage, accountId, year);
			if (cached) return { ...cached, accountId };

			const usage: QuotaUsage = { requests: 0, points: 0 };
			let raw: WrappedRaw | undefined = useRawCache
				? await readRawCache(accountId, year)
				: undefined;
			if (raw) {
				console.info("[wrapped] Raw data from the dev cache: 0 Jira requests");
			} else {
				raw = await loadWrappedData(year, usage, setStep);
				console.info(
					`[wrapped] Loaded ${year} with ${usage.requests} Jira requests, about ${usage.points} points`,
				);
				if (useRawCache) await writeRawCache(accountId, raw);
			}
			const result: CachedStats = {
				stats: computeStats(raw, year, accountId),
				generatedOn: IsoDate.fromDate(new Date()),
				usage,
			};
			saveCachedStats(storage, accountId, result);
			return { ...result, accountId };
		},
	});
	return { ...query, step };
}
