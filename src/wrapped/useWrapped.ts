import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { IsoDate } from "../date-time/IsoWeek";
import { loadAccountId } from "../data/jira/loadAccountId";
import { jiraClient } from "../data/jira/jiraclient";
import { isFakeBackend } from "../Utils/envUtils";
import { getSafeStorage } from "../Utils/safeStorage";
import { computeStats } from "./computeStats";
import { loadProgress } from "./loadProgress";
import { loadWrappedData, type LoadStep } from "./loadWrappedData";
import { JiraRateLimitedError, type QuotaUsage } from "./quota";
import { jiraQuota } from "../data/jira/rateLimit";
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
	/** Set when viewing a colleague's year (dev only, `/wrapped?as=`). */
	viewingAs?: string;
}

/**
 * The year's stats: from localStorage if computed before (not in dev), otherwise loaded
 * from Jira once (no retries, no refetching, since every load spends the
 * shared quota) and saved. In dev, `viewAs` (a name, email or account ID)
 * loads a colleague's year instead, to see what real numbers look like.
 */
export function useWrapped(year: number, viewAs?: string) {
	const colleague = import.meta.env.DEV ? viewAs : undefined;
	const queryKey = ["wrapped", year, colleague ?? null];
	const load = JSON.stringify(queryKey);
	const step = useSyncExternalStore(loadProgress.subscribe, () =>
		loadProgress.get(load),
	);
	const query = useQuery({
		queryKey,
		staleTime: Infinity,
		gcTime: Infinity,
		retry: false,
		refetchOnWindowFocus: false,
		// The error screen doesn't say what went wrong, so the console does.
		queryFn: () =>
			loadStats(year, (next) => loadProgress.set(load, next), colleague)
				.catch((error: unknown) => {
					console.error("[wrapped] Couldn't make the year's stats", error);
					throw error;
				})
				.finally(() => loadProgress.clear(load)),
	});
	return { ...query, step };
}

async function loadStats(
	year: number,
	onStep: (step: LoadStep) => void,
	colleague: string | undefined,
): Promise<WrappedResult> {
	const viewing = colleague ? await findColleague(colleague) : undefined;
	const accountId = viewing?.accountId ?? (await loadAccountId());
	const viewingAs = viewing?.displayName;
	const storage = getSafeStorage();
	// In dev the stats are computed fresh every load: their shape changes
	// often, and against real Jira the raw data comes from the dev cache.
	const cached = import.meta.env.DEV
		? null
		: loadCachedStats(storage, accountId, year);
	if (cached) {
		logStats(viewingAs, cached);
		return { ...cached, accountId, viewingAs };
	}

	const usage: QuotaUsage = { requests: 0, points: 0 };
	let raw: WrappedRaw | undefined = useRawCache
		? await readRawCache(accountId, year)
		: undefined;
	if (raw) {
		console.info("[wrapped] Raw data from the dev cache: 0 Jira requests");
	} else {
		// The account lookup above told us how much of the shared quota is left.
		if (jiraQuota.isNearLimit()) throw new JiraRateLimitedError();
		try {
			raw = await loadWrappedData(year, accountId, usage, onStep, !viewing);
		} finally {
			console.info(
				`[wrapped] Loading ${year} took ${usage.requests} Jira requests, about ${usage.points} points`,
			);
		}
		if (useRawCache) await writeRawCache(accountId, raw);
	}
	const result: CachedStats = {
		stats: computeStats(raw, year, accountId),
		generatedOn: IsoDate.fromDate(new Date()),
		usage,
	};
	saveCachedStats(storage, accountId, result);
	logStats(viewingAs, result);
	return { ...result, accountId, viewingAs };
}

/** Dev only: the one Jira user matching a name, email or account ID. */
async function findColleague(
	query: string,
): Promise<{ accountId: string; displayName: string }> {
	const { response, data } = await jiraClient.GET("/rest/api/3/user/search", {
		params: {
			query: /^[\w-]+:[\w-]+$|^[0-9a-f]{24}$/.test(query)
				? { accountId: query }
				: { query },
		},
	});
	if (!response.ok || !data) throw new Error("Failed to search Jira users");
	const people = data.filter(
		(user) => user.accountType === "atlassian" && user.accountId,
	);
	if (people.length !== 1) {
		console.warn(
			`[wrapped] "${query}" matches ${people.length} Jira users`,
			people.map((user) => `${user.displayName} (${user.accountId})`),
		);
		throw new Error(`"${query}" doesn't match exactly one Jira user`);
	}
	return {
		accountId: people[0].accountId as string,
		displayName: people[0].displayName ?? query,
	};
}

/** Dev only: the numbers behind a colleague's cards, to set copy thresholds by. */
function logStats(viewingAs: string | undefined, result: CachedStats) {
	if (!import.meta.env.DEV) return;
	console.info(
		`[wrapped] Stats for ${viewingAs ?? "you"}`,
		JSON.stringify(result.stats),
	);
}
