import { redirect, type ParsedLocation } from "@tanstack/react-router";
import type { RouterContext } from "../routes/__root";

/** `beforeLoad` guard for routes that need a Jira session. */
export async function requireAuth({
	context,
	location,
}: {
	context: RouterContext;
	location: ParsedLocation;
}) {
	const authResult = await context.auth.getAccessToken();
	if (authResult.kind === "unauthenticated") {
		// The login returns to the page the user opened (see docs/authentication.md).
		throw redirect({
			to: "/login",
			search: location.href === "/" ? {} : { next: location.href },
		});
	} else if (authResult.kind === "error") {
		throw redirect({ to: "/error" });
	}
}
