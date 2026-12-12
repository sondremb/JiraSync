import type { JiraIssueKey } from "../data/issue";
import { IsoDate } from "../date-time/IsoWeek";
import { createJiraClient, type JiraClient } from "../data/jira/jiraclient";
import { loadWorkedIssueIds } from "../data/jira/loadWorkedIssueIds";
import type {
	RawChange,
	RawComment,
	RawIssue,
	RawStatus,
	RawWorklog,
	StatusCategory,
	WrappedRaw,
} from "./raw";
import { quotaFetch, type QuotaUsage } from "./quota";

/** The loading screen's messages, in the order the load reaches them. */
export const loadSteps = [
	"Finner sakene dine…",
	"Leser kommentarene dine…",
	"Teller timene dine…",
	"Følger sakene dine fra To Do til Done…",
] as const;
export type LoadStep = (typeof loadSteps)[number];

/** Parallel worklog requests, so a long year doesn't burst into Jira's rate limit. */
const concurrency = 4;

/**
 * Fetches everything Jira Wrapped needs for `year`, raw, for the account
 * `accountId`. Counts requests and estimated points into `usage`. With
 * `isCurrentUser` false (dev only, `/wrapped?as=`) it loads a colleague's
 * year, as far as the signed-in user can see it.
 */
export async function loadWrappedData(
	year: number,
	accountId: string,
	usage: QuotaUsage,
	onStep: (step: LoadStep) => void,
	isCurrentUser = true,
): Promise<WrappedRaw> {
	// Its own client, so the quota counting and 429 handling see only this
	// load's requests. Aborting stops its requests once the load has failed.
	const stop = new AbortController();
	const client = createJiraClient(quotaFetch(usage, stop.signal));
	try {
		const from = `${year}-01-01`;
		const to = `${year}-12-31`;
		const nextYear = `${year + 1}-01-01`;
		const user = isCurrentUser ? "currentUser()" : `"${accountId}"`;

		onStep("Finner sakene dine…");
		const [workedIds, createdCount, assignedCount, statuses] =
			await Promise.all([
				loadWorkedIssueIds(
					IsoDate.parse(from),
					IsoDate.parse(to),
					user,
					client,
				),
				countIssues(
					client,
					`reporter = ${user} AND created >= "${from}" AND created < "${nextYear}"`,
				),
				countIssues(
					client,
					`assignee WAS ${user} DURING ("${from}", "${nextYear}")`,
				),
				loadStatuses(client),
			]);

		onStep("Leser kommentarene dine…");
		// Functions can't take functions as arguments, so updatedBy gets the account ID, not currentUser().
		// The last clause finds issues finished in the year for the Done card, whoever moved them.
		const issues = await completeComments(
			client,
			await searchIssues(
				client,
				`(worklogAuthor = ${user} AND worklogDate >= "${from}" AND worklogDate <= "${to}") OR issue in updatedBy("${accountId}", "${from}", "${to}") OR (assignee = ${user} AND statusCategory = Done AND updated >= "${from}")`,
			),
		);

		onStep("Teller timene dine…");
		const worklogs = (
			await mapPooled(workedIds.map(String), (id) =>
				loadWorklogs(client, id, from, nextYear),
			)
		).flat();

		onStep("Følger sakene dine fra To Do til Done…");
		const changelogs = await loadChangelogs(
			client,
			issues.map((issue) => issue.id),
		);

		return {
			year,
			issues,
			worklogs,
			changelogs,
			statuses,
			createdCount,
			assignedCount,
		};
	} finally {
		stop.abort();
	}
}

/**
 * Jira times are text with an offset lacking its colon ("+0100"), which not
 * every `Date` parser accepts, or, despite the OpenAPI types, epoch milliseconds
 * (the bulk changelog's `created`).
 */
export function toInstant(jiraTime: string | number): string {
	const date = new Date(
		typeof jiraTime === "number"
			? jiraTime
			: jiraTime.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"),
	);
	if (Number.isNaN(date.getTime()))
		throw new Error(`Invalid Jira time: ${jiraTime}`);
	return date.toISOString();
}

async function countIssues(client: JiraClient, jql: string): Promise<number> {
	const { response, data } = await client.POST(
		"/rest/api/3/search/approximate-count",
		{ body: { jql } },
	);
	if (!response.ok || data?.count == null)
		throw new Error("Failed to count Jira issues");
	return data.count;
}

async function loadStatuses(client: JiraClient): Promise<RawStatus[]> {
	const { response, data } = await client.GET("/rest/api/3/status");
	if (!response.ok || !data) throw new Error("Failed to load Jira statuses");
	return data.flatMap((status) => {
		const category = status.statusCategory?.key;
		return status.id && isCategory(category)
			? [{ id: status.id, name: status.name ?? "", category }]
			: [];
	});
}

const isCategory = (key: unknown): key is StatusCategory =>
	key === "new" || key === "indeterminate" || key === "done";

/**
 * "Resolution cause", a select list: how issues were dismissed before the
 * Canceled status. Jira's own resolution is no use: some workflows set it on
 * every move to Done.
 */
const resolutionCauseField = "customfield_10193";

interface SearchFields {
	summary?: string;
	project?: { key?: string; name?: string };
	assignee?: { accountId?: string } | null;
	[resolutionCauseField]?: { value?: string } | null;
	comment?: {
		comments?: { author?: { accountId?: string }; created?: string }[];
		total?: number;
	};
}

async function searchIssues(
	client: JiraClient,
	jql: string,
): Promise<RawIssue[]> {
	const issues: RawIssue[] = [];
	const seenTokens = new Set<string>();
	let nextPageToken: string | undefined;
	do {
		const { response, data } = await client.POST("/rest/api/3/search/jql", {
			body: {
				jql,
				fields: [
					"summary",
					"project",
					"assignee",
					resolutionCauseField,
					"comment",
				],
				maxResults: 100,
				...(nextPageToken ? { nextPageToken } : {}),
			},
		});
		if (!response.ok || !data?.issues)
			throw new Error("Failed to search Jira issues");
		for (const issue of data.issues) {
			const fields = (issue.fields ?? {}) as SearchFields;
			if (!issue.id || !issue.key) continue;
			issues.push({
				id: issue.id,
				key: issue.key as JiraIssueKey,
				summary: fields.summary ?? "",
				projectKey: fields.project?.key ?? issue.key.split("-")[0],
				projectName: fields.project?.name ?? fields.project?.key ?? "",
				assigneeAccountId: fields.assignee?.accountId ?? null,
				resolutionCause: fields[resolutionCauseField]?.value ?? null,
				comments: toRawComments(fields.comment?.comments ?? []),
				commentTotal:
					fields.comment?.total ?? fields.comment?.comments?.length ?? 0,
			});
		}
		nextPageToken = data.isLast === true ? undefined : data.nextPageToken;
		if (nextPageToken && seenTokens.has(nextPageToken))
			throw new Error("Repeated Jira issue page");
		if (nextPageToken) seenTokens.add(nextPageToken);
	} while (nextPageToken);
	return issues;
}

function toRawComments(
	comments: { author?: { accountId?: string }; created?: string }[],
): RawComment[] {
	return comments.flatMap((comment) =>
		comment.author?.accountId && comment.created
			? [
					{
						authorAccountId: comment.author.accountId,
						created: toInstant(comment.created),
					},
				]
			: [],
	);
}

/**
 * Jira's issue search returns at most 20 comments per issue. Loads every
 * comment for the issues that have more, so the employee's own comments
 * past the first 20 count too.
 */
export async function completeComments(
	client: JiraClient,
	issues: RawIssue[],
): Promise<RawIssue[]> {
	return mapPooled(issues, async (issue) =>
		issue.comments.length < issue.commentTotal
			? { ...issue, comments: await loadComments(client, issue.id) }
			: issue,
	);
}

async function loadComments(
	client: JiraClient,
	issueId: string,
): Promise<RawComment[]> {
	const comments: RawComment[] = [];
	let startAt = 0;
	for (;;) {
		const { response, data } = await client.GET(
			"/rest/api/3/issue/{issueIdOrKey}/comment",
			{
				params: {
					path: { issueIdOrKey: issueId },
					query: { startAt, maxResults: 100, orderBy: "created" },
				},
			},
		);
		if (!response.ok || !data?.comments || data.total == null)
			throw new Error(`Failed to load comments for Jira issue ${issueId}`);
		comments.push(...toRawComments(data.comments));
		startAt += data.comments.length;
		if (startAt >= data.total || data.comments.length === 0) return comments;
	}
}

/** Worklogs by anyone that started in the year, in Norway. */
async function loadWorklogs(
	client: JiraClient,
	issueId: string,
	from: string,
	nextYear: string,
): Promise<RawWorklog[]> {
	const startedAfter =
		IsoDate.toDateAt(IsoDate.parse(from), { hours: 0, minutes: 0 }).getTime() -
		1;
	const startedBefore = IsoDate.toDateAt(IsoDate.parse(nextYear), {
		hours: 0,
		minutes: 0,
	}).getTime();
	const worklogs: RawWorklog[] = [];
	let startAt = 0;
	for (;;) {
		const { response, data } = await client.GET(
			"/rest/api/3/issue/{issueIdOrKey}/worklog",
			{
				params: {
					path: { issueIdOrKey: issueId },
					query: { startedAfter, startedBefore, startAt },
				},
			},
		);
		if (!response.ok || !data?.worklogs || data.total == null)
			throw new Error(`Failed to load worklogs for Jira issue ${issueId}`);
		for (const log of data.worklogs) {
			if (
				!log.author?.accountId ||
				!log.started ||
				log.timeSpentSeconds == null
			)
				continue;
			worklogs.push({
				issueId,
				authorAccountId: log.author.accountId,
				started: toInstant(log.started),
				seconds: log.timeSpentSeconds,
				created: toInstant(log.created ?? log.started),
				updated: toInstant(log.updated ?? log.created ?? log.started),
			});
		}
		startAt += data.worklogs.length;
		if (startAt >= data.total || data.worklogs.length === 0) return worklogs;
	}
}

/** Jira's limit on issues per bulk changelog request. */
const changelogBatchSize = 1000;

async function loadChangelogs(
	client: JiraClient,
	issueIds: string[],
): Promise<RawChange[]> {
	const changes: RawChange[] = [];
	for (let i = 0; i < issueIds.length; i += changelogBatchSize) {
		const batch = issueIds.slice(i, i + changelogBatchSize);
		const seenTokens = new Set<string>();
		let nextPageToken: string | undefined;
		do {
			const { response, data } = await client.POST(
				"/rest/api/3/changelog/bulkfetch",
				{
					body: {
						issueIdsOrKeys: batch,
						fieldIds: ["status"],
						maxResults: 1000,
						...(nextPageToken ? { nextPageToken } : {}),
					},
				},
			);
			if (!response.ok || !data)
				throw new Error("Failed to load Jira changelogs");
			for (const issue of data.issueChangeLogs ?? []) {
				for (const history of issue.changeHistories ?? []) {
					for (const item of history.items ?? []) {
						if (
							item.fieldId === "status" &&
							issue.issueId &&
							history.created &&
							item.from &&
							item.to
						) {
							changes.push({
								issueId: issue.issueId,
								authorAccountId: history.author?.accountId ?? "",
								created: toInstant(history.created),
								fromStatus: item.from,
								toStatus: item.to,
							});
						}
					}
				}
			}
			nextPageToken = data.nextPageToken ?? undefined;
			if (nextPageToken && seenTokens.has(nextPageToken))
				throw new Error("Repeated Jira changelog page");
			if (nextPageToken) seenTokens.add(nextPageToken);
		} while (nextPageToken);
	}
	return changes;
}

/**
 * `map` with at most `concurrency` calls in flight, results in input order.
 * After a call fails, no new calls start.
 */
export async function mapPooled<T, R>(
	items: T[],
	fn: (item: T) => Promise<R>,
): Promise<R[]> {
	const results: R[] = [];
	let next = 0;
	let failed = false;
	const worker = async () => {
		while (!failed && next < items.length) {
			const index = next++;
			try {
				results[index] = await fn(items[index]);
			} catch (error) {
				failed = true;
				throw error;
			}
		}
	};
	await Promise.all(
		Array.from({ length: Math.min(concurrency, items.length) }, worker),
	);
	return results;
}
