import { safeNext } from "../login/safeNext";

/**
 * What jira-auth-init hands to jira-auth-callback, through one short-lived
 * cookie: the PKCE code verifier and the page to return to after the login.
 * One cookie, because the local Netlify runtime sends only one Set-Cookie
 * header per function response.
 */
export type LoginFlow = {
	codeVerifier: string;
	next: string;
};

/**
 * Longest cookie value to set, encoded. Browsers drop cookies over about 4 KB,
 * and with it the code verifier, which fails the login.
 */
export const maxLoginFlowLength = 2048;

/** Falls back to `next: "/"` when a long `next` would make the cookie too big. */
export function serializeLoginFlow(flow: LoginFlow): string {
	const value = JSON.stringify(flow);
	return encodeURIComponent(value).length <= maxLoginFlowLength
		? value
		: JSON.stringify({ ...flow, next: "/" });
}

/**
 * Reads the cookie back. `next` is checked again, since the cookie could have
 * been set by something other than jira-auth-init.
 */
export function parseLoginFlow(value: string | undefined): {
	codeVerifier: string | undefined;
	next: string;
} {
	let parsed: unknown;
	try {
		parsed = JSON.parse(value ?? "");
	} catch {
		parsed = undefined;
	}
	const fields =
		typeof parsed === "object" && parsed !== null
			? (parsed as Record<string, unknown>)
			: {};
	return {
		codeVerifier:
			typeof fields.codeVerifier === "string" ? fields.codeVerifier : undefined,
		next: safeNext(typeof fields.next === "string" ? fields.next : undefined),
	};
}
