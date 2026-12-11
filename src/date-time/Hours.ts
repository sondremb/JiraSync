import type { Brand } from "../Utils/brandedTypes";

/**
 * A number of hours, as Bekk counts them. Created where hours enter the app
 * (Jira seconds, Bekk's API, the overtime slider), so seconds or plain counts
 * can't stand in for hours. Arithmetic on a branded number drops the brand,
 * so it goes through the helpers here.
 */
export type Hours = Brand<number, "Hours">;

export const Hours = {
	zero: 0 as Hours,
	/** A value that is already in hours, such as Bekk's `hours` field. */
	of(hours: number): Hours {
		return hours as Hours;
	},
	/** Jira reports time spent in seconds. */
	fromSeconds(seconds: number): Hours {
		return (seconds / 3600) as Hours;
	},
	add(a: Hours, b: Hours): Hours {
		return (a + b) as Hours;
	},
	subtract(a: Hours, b: Hours): Hours {
		return (a - b) as Hours;
	},
	/** The total, added left to right from zero. */
	sum(values: readonly Hours[]): Hours {
		return values.reduce(Hours.add, Hours.zero);
	},
	/** `value`, kept between `min` and `max`. */
	clamp(value: Hours, min: Hours, max: Hours): Hours {
		return Math.min(Math.max(value, min), max) as Hours;
	},
};
