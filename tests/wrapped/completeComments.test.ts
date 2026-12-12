import createClient from "openapi-fetch";
import { describe, expect, test, vi } from "vitest";
import type { JiraIssueKey } from "../../src/data/issue";
import type { JiraClient } from "../../src/data/jira/jiraclient";
import type { paths } from "../../src/generated/jira-issues";
import { completeComments } from "../../src/wrapped/loadWrappedData";
import type { RawIssue } from "../../src/wrapped/raw";

// loadWrappedData's real client reads env config, which CI doesn't have.
vi.mock("../../src/data/jira/jiraclient", () => ({
	jiraClient: {},
	createJiraClient: () => ({}),
}));

const comment = (i: number) => ({
	author: { accountId: i % 2 === 0 ? "me" : "colleague" },
	created: `2026-03-${String(1 + (i % 28)).padStart(2, "0")}T10:00:00.000+0100`,
});

/** A fake Jira with one issue's comments, in pages of `pageSize`. */
const fakeJira = (total: number, pageSize: number) => {
	const requests: URL[] = [];
	const send = vi.fn(async (request: Request) => {
		const url = new URL(request.url);
		requests.push(url);
		const startAt = Number(url.searchParams.get("startAt"));
		const comments = Array.from({ length: total }, (_, i) => comment(i)).slice(
			startAt,
			startAt + pageSize,
		);
		return Response.json({ startAt, maxResults: pageSize, total, comments });
	});
	const client = createClient<paths>({
		baseUrl: "https://jira.example",
		fetch: send,
	}) as JiraClient;
	return { client, requests };
};

const issue = (comments: number, commentTotal: number): RawIssue => ({
	id: "10001",
	key: "PASX-1" as JiraIssueKey,
	summary: "",
	projectKey: "PASX",
	projectName: "PASX",
	assigneeAccountId: null,
	resolutionCause: null,
	comments: Array.from({ length: comments }, () => ({
		authorAccountId: "me",
		created: "2026-03-01T09:00:00.000Z",
	})),
	commentTotal,
});

describe("completeComments", () => {
	test("asks Jira for nothing when the search returned every comment", async () => {
		const { client, requests } = fakeJira(5, 100);
		const issues = [issue(5, 5)];
		expect(await completeComments(client, issues)).toEqual(issues);
		expect(requests).toEqual([]);
	});

	test("loads every comment, page by page, for an issue with more than the search returned", async () => {
		const { client, requests } = fakeJira(45, 20);
		const [complete] = await completeComments(client, [issue(20, 45)]);
		expect(complete.comments).toHaveLength(45);
		expect(complete.comments[1]).toEqual({
			authorAccountId: "colleague",
			created: "2026-03-02T09:00:00.000Z",
		});
		expect(requests.map((url) => url.searchParams.get("startAt"))).toEqual([
			"0",
			"20",
			"40",
		]);
		expect(requests[0].pathname).toBe("/rest/api/3/issue/10001/comment");
	});
});
