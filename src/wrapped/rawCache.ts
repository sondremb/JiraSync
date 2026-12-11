import type { WrappedRaw } from "./raw";

/**
 * Dev only: the raw Jira data in IndexedDB, so stats and copy can be tweaked
 * against real Jira without spending the shared quota on every reload. It
 * holds colleagues' comments and worklogs: never commit it or use it as a
 * fixture. Callers check `import.meta.env.DEV`.
 */

const dbName = "jirasync-wrapped-dev";
const storeName = "raw";

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(dbName, 1);
		request.onupgradeneeded = () => request.result.createObjectStore(storeName);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

async function run<T>(
	mode: IDBTransactionMode,
	action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
	const db = await openDb();
	try {
		return await new Promise<T>((resolve, reject) => {
			const request = action(
				db.transaction(storeName, mode).objectStore(storeName),
			);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
	} finally {
		db.close();
	}
}

/** Bump when `WrappedRaw` changes, so old entries are loaded again. */
const rawCacheVersion = 5;
const key = (accountId: string, year: number) =>
	`v${rawCacheVersion}:${accountId}:${year}`;

export async function readRawCache(
	accountId: string,
	year: number,
): Promise<WrappedRaw | undefined> {
	try {
		return await run<WrappedRaw | undefined>("readonly", (store) =>
			store.get(key(accountId, year)),
		);
	} catch {
		return undefined;
	}
}

export async function writeRawCache(accountId: string, raw: WrappedRaw) {
	try {
		await run("readwrite", (store) => store.put(raw, key(accountId, raw.year)));
	} catch {
		// Without the cache the next load just asks Jira again.
	}
}

export async function clearRawCache() {
	await run("readwrite", (store) => store.clear());
}
