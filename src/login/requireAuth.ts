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
		throw redirect({ to: "/login", search: loginSearch(location.href) });
	} else if (authResult.kind === "error") {
		throw redirect({ to: "/error" });
	}
}

/**
 * The `/login` search that returns to the page the user opened (see
 * docs/authentication.md). Leaves `next` out for `/`, the default.
 */
export function loginSearch(href: string): { next?: string } {
	return href === "/" ? {} : { next: href };
}
