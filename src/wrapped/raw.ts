import type { JiraIssueKey } from "../data/issue";
/**
 * Everything `loadWrappedData` fetches from Jira for one year, unprocessed.
 * `computeStats` turns it into `WrappedStats`. Instants are UTC strings from
 * `Date.toISOString()`, so they sort as text, and the object survives JSON and
 * IndexedDB unchanged.
 */
export interface WrappedRaw {
	year: number;
	/**
	 * The employee's own issues: issues with their worklogs in the year, issues
	 * they updated (or commented on) in the year, and issues assigned to them
	 * that are now done.
	 */
	issues: RawIssue[];
	/** Worklogs by anyone on the employee's worked issues, from around the year. */
	worklogs: RawWorklog[];
	/** Status changes on the employee's issues, by anyone, at any time. */
	changelogs: RawChange[];
	/** Every status Jira knows, so changelogs can be read as status categories. */
	statuses: RawStatus[];
	/** Issues the employee reported in the year. */
	createdCount: number;
	/** Issues assigned to the employee at some point in the year. */
	assignedCount: number;
}

export interface RawIssue {
	id: string;
	key: JiraIssueKey;
	summary: string;
	projectKey: string;
	projectName: string;
	/** The current assignee, or null when unassigned. */
	assigneeAccountId: string | null;
	/**
	 * The "resolution cause" custom field's value, or null: set when an issue
	 * went to Done without being done, in projects from before the Canceled
	 * status. Which cause is picked is not to be trusted.
	 */
	resolutionCause: string | null;
	/** At most the first 20, as Jira's issue search returns them. */
	comments: RawComment[];
	/** Every comment on the issue, from any year: `comments` stops at 20. */
	commentTotal: number;
}

export interface RawComment {
	authorAccountId: string;
	created: string;
}

export interface RawWorklog {
	issueId: string;
	authorAccountId: string;
	/** When the work started, as the employee entered it. Jira's UI suggests the time of logging. */
	started: string;
	seconds: number;
	/** When the worklog was logged. */
	created: string;
	/** When the worklog was last changed: `created` when never changed. */
	updated: string;
}

/** One changelog entry's status change, by `authorAccountId`. */
export interface RawChange {
	issueId: string;
	authorAccountId: string;
	created: string;
	/** Status IDs. */
	fromStatus: string;
	toStatus: string;
}

/** Jira's status categories: To Do, In Progress and Done. */
export type StatusCategory = "new" | "indeterminate" | "done";

export interface RawStatus {
	id: string;
	name: string;
	category: StatusCategory;
}
