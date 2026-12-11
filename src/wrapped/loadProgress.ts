import type { LoadStep } from "./loadWrappedData";

/**
 * The step each running load has reached, by load. A load outlives the page
 * that started it (the query keeps running), so its step can't live in
 * component state: a page opened mid-load reads the step from here.
 */
export function createLoadProgress() {
	const steps = new Map<string, LoadStep>();
	const listeners = new Set<() => void>();
	const notify = () => {
		for (const listener of listeners) listener();
	};
	return {
		get: (load: string): LoadStep | null => steps.get(load) ?? null,
		set(load: string, step: LoadStep) {
			if (steps.get(load) === step) return;
			steps.set(load, step);
			notify();
		},
		/** When a load ends, so a later load of the same year starts from the first step. */
		clear(load: string) {
			if (steps.delete(load)) notify();
		},
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
}

export const loadProgress = createLoadProgress();
