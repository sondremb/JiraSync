/**
 * Where to send the user after a login: `next` if it is a path on this
 * origin, otherwise `/`, so the login can't be used as an open redirect.
 * Paths that would undo or restart the login fall back to `/` too: the
 * Netlify functions (`jira-auth-logout` would log the user straight out,
 * `jira-auth-init` would loop) and `/login`.
 *
 * The app and the Netlify functions both use it, so keep this module free of
 * browser and Vite APIs.
 */
export function safeNext(next: string | null | undefined): string {
	if (!next) return "/";
	// A single leading slash keeps it on this origin; "//" and "/\" would leave it.
	if (!/^\/(?![/\\])/.test(next)) return "/";
	// Browsers drop tabs and newlines from URLs, so "/\t/evil.com" becomes "//evil.com".
	if ([...next].some(isControlCharacter)) return "/";
	if (isBlockedPath(next)) return "/";
	return next;
}

function isBlockedPath(next: string): boolean {
	let path: string;
	try {
		// URL resolves "/./" and "/../" the way the browser will, and
		// decoding catches "/%2Enetlify/".
		path = decodeURIComponent(new URL(next, "http://x").pathname).toLowerCase();
	} catch {
		return true;
	}
	return (
		path.startsWith("/.netlify/") || path === "/login" || path === "/login/"
	);
}

function isControlCharacter(char: string): boolean {
	const code = char.charCodeAt(0);
	return code < 0x20 || code === 0x7f;
}
