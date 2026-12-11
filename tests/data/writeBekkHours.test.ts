import { Hours } from "../../src/date-time/Hours";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { IsoDate } from "../../src/date-time/IsoWeek";
import type { BekkTimecodeId } from "../../src/reconciliation/entities";
import { bekkClient } from "../../src/data/bekkclient";
import { writeBekkHours } from "../../src/data/writeBekkHours";

vi.mock("../../src/data/bekkclient", () => ({
	bekkClient: { PUT: vi.fn(), DELETE: vi.fn() },
}));
vi.mock("../../src/login/bekk/bekkLogin", () => ({ getEmployeeId: () => 42 }));
const put = vi.mocked(bekkClient.PUT);
const remove = vi.mocked(bekkClient.DELETE);
const date = IsoDate.parse("2025-02-03");
const change = {
	date,
	timecodeId: 201 as BekkTimecodeId,
	currentHours: Hours.of(2),
	targetHours: Hours.of(3),
};

beforeEach(() => {
	put.mockReset();
	remove.mockReset();
});

describe("writeBekkHours", () => {
	test("puts Jira target hours on a mismatched timecode", async () => {
		put.mockResolvedValue({
			response: { ok: true },
			data: { validationInfo: [] },
		} as never);
		await writeBekkHours(change);
		expect(put).toHaveBeenCalledExactlyOnceWith(
			"/timesheets/employee/{employeeId}",
			{
				params: { path: { employeeId: 42 } },
				body: { timecodeId: 201, date, hours: 3, comment: "" },
			},
		);
		expect(remove).not.toHaveBeenCalled();
	});

	test("deletes hours when Jira target is zero", async () => {
		remove.mockResolvedValue({ response: { ok: true } } as never);
		await writeBekkHours({ ...change, targetHours: Hours.of(0) });
		expect(remove).toHaveBeenCalledExactlyOnceWith(
			"/timesheets/employee/{employeeId}",
			{
				params: { path: { employeeId: 42 } },
				body: { timecodeId: 201, date },
			},
		);
		expect(put).not.toHaveBeenCalled();
	});

	test("rejects failed HTTP responses and validation messages", async () => {
		put
			.mockResolvedValueOnce({ response: { ok: false, status: 403 } } as never)
			.mockResolvedValueOnce({
				response: { ok: true },
				data: { validationInfo: ["Comment required"] },
			} as never);
		await expect(writeBekkHours(change)).rejects.toThrow("Bekk rejected");
		await expect(writeBekkHours(change)).rejects.toThrow("Comment required");
	});

	test("rejects a successful HTTP response without the update result", async () => {
		put.mockResolvedValue({ response: { ok: true }, data: undefined } as never);
		await expect(writeBekkHours(change)).rejects.toThrow(
			"Bekk rejected the update",
		);
	});
});
