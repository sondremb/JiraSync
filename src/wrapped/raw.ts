/**
 * Everything `loadWrappedData` fetches from Jira for one year, unprocessed.
 * `computeStats` turns it into `WrappedStats`. Instants are UTC strings from
 * `Date.toISOString()`, so they sort as text, and the object survives JSON and
 * IndexedDB unchanged.
 */
export interface WrappedRaw {
	year: number;
	/** The employee's own issues: issues with their worklogs in the year, plus issues they updated in the year. */
	issues: RawIssue[];
	/** Worklogs by anyone on the employee's worked issues, from around the year. */
	worklogs: RawWorklog[];
	/** Status and resolution changes on the employee's issues, by anyone, at any time. */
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
	key: string;
	summary: string;
	projectKey: string;
	projectName: string;
	/** At most the first 20, as Jira's issue search returns them. */
	comments: RawComment[];
}

export interface RawComment {
	authorAccountId: string;
	created: string;
}

export interface RawWorklog {
	issueId: string;
	authorAccountId: string;
	started: string;
	seconds: number;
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
	category: StatusCategory;
}
