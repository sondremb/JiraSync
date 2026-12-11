import { describe, expect, test, vi } from "vitest";
import { createLoadProgress } from "../../src/wrapped/loadProgress";

describe("loadProgress", () => {
	test("has no step for a load that hasn't reported one", () => {
		expect(createLoadProgress().get("2026")).toBeNull();
	});

	test("keeps each load's latest step for a page that subscribes later", () => {
		const progress = createLoadProgress();
		progress.set("2026", "Finner sakene dine…");
		progress.set("2026", "Teller timene dine…");
		progress.set("2025", "Finner sakene dine…");
		expect(progress.get("2026")).toBe("Teller timene dine…");
		expect(progress.get("2025")).toBe("Finner sakene dine…");
	});

	test("tells subscribers about changes, not repeats, until they unsubscribe", () => {
		const progress = createLoadProgress();
		const listener = vi.fn();
		const unsubscribe = progress.subscribe(listener);
		progress.set("2026", "Finner sakene dine…");
		progress.set("2026", "Finner sakene dine…");
		progress.clear("2026");
		progress.clear("2026");
		expect(listener).toHaveBeenCalledTimes(2);
		unsubscribe();
		progress.set("2026", "Teller timene dine…");
		expect(listener).toHaveBeenCalledTimes(2);
	});

	test("forgets a load's step once it ends", () => {
		const progress = createLoadProgress();
		progress.set("2026", "Teller timene dine…");
		progress.clear("2026");
		expect(progress.get("2026")).toBeNull();
	});
});
