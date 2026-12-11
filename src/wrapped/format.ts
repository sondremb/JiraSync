import { Hours } from "../date-time/Hours";
import { IsoDate, formatHours } from "../date-time/IsoWeek";
import { nb } from "date-fns/locale/nb";

/** Small text helpers shared by the cards and the persona. */

export const formatCount = (count: number) =>
	new Intl.NumberFormat("nb-NO").format(count);

/** "1 time", "3 timer". */
export const plural = (count: number, one: string, many: string) =>
	`${formatCount(count)} ${count === 1 ? one : many}`;

/** Hours rounded to the half hour, with a decimal comma: "1 482,5". */
export const roundHours = (hours: number) =>
	formatHours(Hours.of(Math.round(hours * 2) / 2));
export const hoursText = (hours: number) =>
	`${roundHours(hours)} ${Math.round(hours * 2) / 2 === 1 ? "time" : "timer"}`;
/** An average, to one decimal: "7,4". */
export const formatAverage = (value: number) =>
	new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 1 }).format(value);
export const percent = (share: number) => `${Math.round(share * 100)} %`;

export const capitalize = (text: string) =>
	text[0].toUpperCase() + text.slice(1);
/** "14. mars" */
export const dayText = (date: IsoDate) =>
	IsoDate.format(date, "d. MMMM", { locale: nb });
