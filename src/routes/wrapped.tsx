import { createFileRoute } from "@tanstack/react-router";
import { requireAuth } from "../login/requireAuth";
import { WrappedPage } from "../wrapped/WrappedPage";

// Jira Wrapped (#75). Unshipping it means deleting src/wrapped/ and its few references.
export const Route = createFileRoute("/wrapped")({
	component: WrappedPage,
	// Dev only: `?as=<name, email or account ID>` shows a colleague's year.
	validateSearch: (search: Record<string, unknown>): { as?: string } =>
		typeof search.as === "string" && search.as ? { as: search.as } : {},
	beforeLoad: requireAuth,
});
