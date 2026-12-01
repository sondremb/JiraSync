import type { components } from "../generated/bekk-timekeeper";
import { getEmployeeId } from "../login/bekk/bekkLogin";
import { Hours } from "../date-time/Hours";
import { IsoMonth } from "../date-time/IsoWeek";
import type { OvertimeSummary } from "../overtime/overtime";
import { bekkClient } from "./bekkclient";

type BekkOvertimeSummary = components["schemas"]["OvertimeSummaryViewModel"];

/**
 * Bekk's summary as the hours to sign. A month that was signed before still
 * gets signed again with whatever `hoursForSigning` Bekk reports, so
 * `signingResult` is left out (docs/how-employees-log-hours.md).
 */
export const overtimeSummaryFromBekk = (
	summary: BekkOvertimeSummary,
): OvertimeSummary => {
	const { hoursForSigning } = summary;
	const clearing = hoursForSigning.halfYearFlexClearing;
	const payoutHours = Hours.of(clearing?.flexBalanceForPayout ?? 0);
	const deletedHours = Hours.of(clearing?.flexBalanceForDeletion ?? 0);
	return {
		month: IsoMonth.fromParts(summary),
		fromWeek: summary.fromWeek,
		toWeek: summary.toWeek,
		overtimeHours: Hours.of(summary.overtimeHours),
		flexBalanceHours: Hours.of(summary.flexBalanceHours),
		mandatoryFlex: Hours.of(hoursForSigning.mandatoryFlex),
		mandatoryPayout: Hours.of(hoursForSigning.mandatoryPayout),
		allocatable: Hours.of(hoursForSigning.allocatable),
		...(payoutHours !== 0 || deletedHours !== 0
			? { halfYearClearing: { payoutHours, deletedHours } }
			: {}),
	};
};

export async function loadOvertimeSummary(
	month: IsoMonth,
): Promise<OvertimeSummary> {
	const employeeId = getEmployeeId();
	const { data, response } = await bekkClient.GET(
		"/overtime/employees/{employeeId}/summary",
		{ params: { path: { employeeId }, query: IsoMonth.toParts(month) } },
	);
	if (!response.ok || !data) {
		throw new Error(`Kunne ikke hente overtid (${response.status})`);
	}
	return overtimeSummaryFromBekk(data);
}
