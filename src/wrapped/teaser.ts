import type { KeyValueStorage } from "../Utils/safeStorage";

export const teaserDismissedKey = (year: number) =>
	`wrapped:teaserDismissed:${year}`;

export function isTeaserDismissed(storage: KeyValueStorage, year: number) {
	try {
		return storage.getItem(teaserDismissedKey(year)) === "true";
	} catch {
		return false;
	}
}

export function dismissTeaser(storage: KeyValueStorage, year: number) {
	try {
		storage.setItem(teaserDismissedKey(year), "true");
	} catch {
		// Blocked storage: the teaser comes back next visit.
	}
}
