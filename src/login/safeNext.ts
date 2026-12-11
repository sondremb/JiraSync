/**
 * Where to send the user after a login: `next` if it is a path on this
 * origin, otherwise `/`, so the login can't be used as an open redirect.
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
	return next;
}

function isControlCharacter(char: string): boolean {
	const code = char.charCodeAt(0);
	return code < 0x20 || code === 0x7f;
}
