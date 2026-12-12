import { http, HttpResponse } from "msw";
import { IsoDate } from "../../date-time/IsoWeek";
import { jiraBaseUrl } from "../../data/jira/jiraclient";
import type { FakeStore } from "../../fake/fakeStore";
import type { FakeYear } from "./fakeYear";

const jira = (path: string) => `${jiraBaseUrl}${path}`;

/** The fake's issue search and worklog answers come from `store`; these add what only Jira Wrapped asks for. */
export function wrappedFakeHandlers(
	year: FakeYear,
	store: Pick<
		FakeStore,
		"accountId" | "issues" | "projects" | "worklogsBetween"
	>,
	isAuthorized: (request: Request) => boolean,
) {
	const unauthorized = () => new HttpResponse(null, { status: 401 });
	const projectName = (key: string) =>
		store.projects().find((p) => p.key === key)?.name ?? key;
	// Oldest first, as Jira orders them.
	const commentsOn = (issueId: number) =>
		year.comments
			.filter((c) => c.issueId === issueId)
			.sort((a, b) => a.created.getTime() - b.created.getTime());
	const toJiraComment = (c: FakeYear["comments"][number]) => ({
		author: { accountId: c.authorAccountId },
		created: c.created.toISOString(),
	});

	return [
		http.post(
			jira("/rest/api/3/search/approximate-count"),
			async ({ request }) => {
				if (!isAuthorized(request)) return unauthorized();
				const { jql } = (await request.json()) as { jql: string };
				if (jql.startsWith("reporter = currentUser()"))
					return HttpResponse.json({ count: year.createdCount });
				if (jql.startsWith("assignee WAS currentUser()"))
					return HttpResponse.json({ count: year.assignedCount });
				return HttpResponse.json(
					{ errorMessages: [`The fake backend can't count: ${jql}`] },
					{ status: 400 },
				);
			},
		),

		http.get(jira("/rest/api/3/status"), ({ request }) => {
			if (!isAuthorized(request)) return unauthorized();
			return HttpResponse.json(
				year.statuses.map((s) => ({
					id: s.id,
					name: s.name,
					statusCategory: { key: s.category },
				})),
			);
		}),

		// Wrapped's issue search: issues with my worklogs in the year, or that I updated.
		http.post(jira("/rest/api/3/search/jql"), async ({ request }) => {
			if (!isAuthorized(request)) return unauthorized();
			const { jql } = (await request.json()) as { jql: string };
			const from = /worklogDate >= "([^"]+)"/.exec(jql)?.[1];
			const to = /worklogDate <= "([^"]+)"/.exec(jql)?.[1];
			if (!from || !to || !jql.includes(`updatedBy("${store.accountId}"`))
				return HttpResponse.json(
					{ errorMessages: [`The fake backend can't search for: ${jql}`] },
					{ status: 400 },
				);
			const worked = new Set(
				store
					.worklogsBetween(IsoDate.parse(from), IsoDate.parse(to))
					.filter((log) => log.authorAccountId === store.accountId)
					.map((log) => log.issueId),
			);
			const updated = new Set(year.issues.map((issue) => issue.id));
			const yearIssue = (id: number) =>
				year.issues.find((issue) => issue.id === id);
			const issues = store
				.issues()
				.filter((issue) => worked.has(issue.id) || updated.has(issue.id));
			return HttpResponse.json({
				isLast: true,
				issues: issues.map((issue) => {
					const extra = yearIssue(issue.id);
					const comments = commentsOn(issue.id);
					return {
						id: String(issue.id),
						key: issue.key,
						fields: {
							summary: issue.summary,
							project: {
								key: issue.projectKey,
								name: extra?.projectName ?? projectName(issue.projectKey),
							},
							assignee: extra?.assigneeAccountId
								? { accountId: extra.assigneeAccountId }
								: null,
							customfield_10193: extra?.resolutionCause
								? { value: extra.resolutionCause }
								: null,
							comment: {
								total: comments.length,
								// Like Jira: at most the first 20.
								comments: comments.slice(0, 20).map(toJiraComment),
							},
						},
					};
				}),
			});
		}),

		http.get(
			jira("/rest/api/3/issue/:issueId/comment"),
			({ request, params }) => {
				if (!isAuthorized(request)) return unauthorized();
				const url = new URL(request.url);
				const startAt = Number(url.searchParams.get("startAt") ?? 0);
				const maxResults = Number(url.searchParams.get("maxResults") ?? 5000);
				const comments = commentsOn(Number(params.issueId));
				return HttpResponse.json({
					startAt,
					maxResults,
					total: comments.length,
					comments: comments
						.slice(startAt, startAt + maxResults)
						.map(toJiraComment),
				});
			},
		),

		http.post(jira("/rest/api/3/changelog/bulkfetch"), async ({ request }) => {
			if (!isAuthorized(request)) return unauthorized();
			const { issueIdsOrKeys } = (await request.json()) as {
				issueIdsOrKeys: string[];
			};
			return HttpResponse.json({
				issueChangeLogs: issueIdsOrKeys.map((issueId) => ({
					issueId,
					changeHistories: year.changes
						.filter((change) => String(change.issueId) === issueId)
						.map((change, index) => ({
							id: `${issueId}-${index}`,
							author: { accountId: change.authorAccountId },
							created: change.created.toISOString(),
							items: [{ fieldId: "status", from: change.from, to: change.to }],
						})),
				})),
			});
		}),
	];
}
