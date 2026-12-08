import { createFileRoute } from "@tanstack/react-router";
import { requireAuth } from "../login/requireAuth";
import { WrappedPage } from "../wrapped/WrappedPage";

// Jira Wrapped (#75). Unshipping it means deleting src/wrapped/ and its few references.
export const Route = createFileRoute("/wrapped")({
	component: WrappedPage,
	beforeLoad: requireAuth,
});
