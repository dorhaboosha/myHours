import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { isAppError, type ErrorCode, type ErrorDetails } from "@/modules/errors";
import { endWorkday, getTodayView, startWorkday } from "@/modules/workday/workday";
import { createMember, createPeriod, createRecord, createSettings, resetDatabase } from "./helpers";

// The bot's start / stop / status scenarios (WorkdayService.test.ts and its integration
// tests), against the test database. Israel in December is UTC+2: 06:00Z is 08:00 there.

const MIN = 60_000;
const TODAY = new Date("2026-12-24");
/** A moment on 2026-12-24 in Israel, from its UTC time. */
const at = (time: string) => new Date(`2026-12-24T${time}:00Z`);

async function refusal(
  promise: Promise<unknown>,
): Promise<{ code: ErrorCode; details: ErrorDetails }> {
  try {
    await promise;
  } catch (error) {
    if (isAppError(error)) return { code: error.code, details: error.details };
    throw error;
  }
  throw new Error("expected a refusal");
}

function todayRecord() {
  return prisma.dailyRecord.findUniqueOrThrow({
    where: { memberKey_workDate: { memberKey: "dor", workDate: TODAY } },
    include: { workPeriods: { orderBy: { startTime: "asc" } } },
  });
}

/** Today as a closed WORK day, with closed periods (UTC "HH:mm" pairs). */
async function closedDay(...periods: [string, string][]) {
  const minutes = periods.reduce(
    (total, [start, end]) => total + (at(end).getTime() - at(start).getTime()) / MIN,
    0,
  );
  const record = await createRecord({
    workDate: TODAY,
    startTime: at(periods[0][0]),
    expectedEndTime: new Date(at(periods[0][0]).getTime() + 528 * MIN),
    endTime: at(periods[periods.length - 1][1]),
    workedMinutes: minutes,
  });
  for (const [start, end] of periods) {
    await createPeriod(record.id, at(start).toISOString(), at(end).toISOString());
  }
  return record;
}

/** Today as an absence without hours. */
function absenceDay(
  recordType: "VACATION" | "SICK" | "HOLIDAY" | "HOLIDAY_EVE",
  absencePortion: "FULL" | "HALF",
  creditedMinutes: number,
  debit: { debitedLeaveField: "VACATION" | "SICK"; debitedLeaveDays: number } | null = null,
) {
  return createRecord({
    workDate: TODAY,
    recordType,
    absencePortion,
    creditedMinutes,
    startTime: null,
    expectedEndTime: null,
    workedMinutes: 0,
    ...debit,
  });
}

beforeEach(async () => {
  await resetDatabase();
  await createMember();
  await createSettings();
});

afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

describe("startWorkday: the day's first period", () => {
  it("creates today's WORK day with period 1, expected to end after the required time", async () => {
    await startWorkday("dor", at("06:03"));
    const record = await todayRecord();
    expect(record).toMatchObject({
      recordType: "WORK",
      absencePortion: null,
      startTime: at("06:03"),
      endTime: null,
      creditedMinutes: 0,
      expectedEndTime: new Date(at("06:03").getTime() + 528 * MIN),
    });
    expect(record.workPeriods).toMatchObject([{ startTime: at("06:03"), endTime: null }]);
  });

  it("dates the day in the settings' time zone, not in UTC", async () => {
    // 23:30 UTC on the 23rd is already 01:30 on the 24th in Israel.
    await startWorkday("dor", new Date("2026-12-23T23:30:00Z"));
    expect((await todayRecord()).startTime).toEqual(new Date("2026-12-23T23:30:00Z"));
  });

  it("refuses a second start while a period is open, and writes nothing", async () => {
    await startWorkday("dor", at("06:00"));
    expect((await refusal(startWorkday("dor", at("07:00")))).code).toBe(
      "DAILY_RECORD_ALREADY_EXISTS",
    );
    expect((await todayRecord()).workPeriods).toHaveLength(1);
  });

  it("refuses while a period is open on an earlier date, and names that date", async () => {
    const open = await createRecord({ workDate: new Date("2026-12-23") });
    await createPeriod(open.id, "2026-12-23T06:00:00Z");
    const { code, details } = await refusal(startWorkday("dor", at("06:00")));
    expect(code).toBe("PREVIOUS_RECORD_STILL_OPEN");
    expect(details.openDate).toBe("2026-12-23");
    expect(await prisma.dailyRecord.count()).toBe(1);
  });

  it("refuses before the first-time setup", async () => {
    await prisma.workSettings.deleteMany();
    expect((await refusal(startWorkday("dor", at("06:00")))).code).toBe("USER_SETTINGS_NOT_FOUND");
  });

  it("creates one day and one period when the first start is sent twice at once", async () => {
    const results = await Promise.allSettled([
      startWorkday("dor", at("06:00")),
      startWorkday("dor", at("06:00")),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(isAppError(rejected.reason, "DAILY_RECORD_ALREADY_EXISTS")).toBe(true);
    expect(await prisma.dailyRecord.count()).toBe(1);
    expect(await prisma.workPeriod.count()).toBe(1);
  });
});

describe("startWorkday: two starts just around midnight", () => {
  it("opens one day only, and refuses the other start", async () => {
    // 23:59:50 on the 24th and 00:00:10 on the 25th in Israel, from two devices.
    const results = await Promise.allSettled([
      startWorkday("dor", new Date("2026-12-24T21:59:50Z")),
      startWorkday("dor", new Date("2026-12-24T22:00:10Z")),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(isAppError(rejected.reason, "PREVIOUS_RECORD_STILL_OPEN")).toBe(true);
    expect(await prisma.dailyRecord.count()).toBe(1);
    expect(await prisma.workPeriod.count({ where: { endTime: null } })).toBe(1);
  });
});

describe("startWorkday: another period", () => {
  it("opens period 2 on the same day; the expected end covers only what is missing", async () => {
    // Period 1: 300 minutes.
    const record = await closedDay(["06:00", "11:00"]);
    await startWorkday("dor", at("12:00"));

    const after = await todayRecord();
    expect(after.id).toBe(record.id);
    // The day keeps its first start and is open again.
    expect(after.startTime).toEqual(at("06:00"));
    expect(after.endTime).toBeNull();
    // 528 − 300 = 228 minutes still missing.
    expect(after.expectedEndTime).toEqual(new Date(at("12:00").getTime() + 228 * MIN));
    expect(after.workPeriods.map((p) => p.endTime)).toEqual([at("11:00"), null]);
  });

  it("expects the end now when the required time is already covered", async () => {
    await closedDay(["06:00", "15:00"]);
    await startWorkday("dor", at("16:00"));
    expect((await todayRecord()).expectedEndTime).toEqual(at("16:00"));
  });

  it("refuses a fifth period, and leaves the day as it was", async () => {
    await closedDay(["06:00", "07:00"], ["08:00", "09:00"], ["10:00", "11:00"], ["12:00", "13:00"]);
    const { code, details } = await refusal(startWorkday("dor", at("14:00")));
    expect(code).toBe("WORK_PERIOD_LIMIT_REACHED");
    expect(details.max).toBe(4);
    const after = await todayRecord();
    expect(after.endTime).toEqual(at("13:00"));
    expect(after.workPeriods).toHaveLength(4);
  });

  it("opens only one period when two starts race on a closed day", async () => {
    await closedDay(["06:00", "07:00"]);
    const results = await Promise.allSettled([
      startWorkday("dor", at("08:00")),
      startWorkday("dor", at("08:00")),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(isAppError(rejected.reason, "DAILY_RECORD_ALREADY_EXISTS")).toBe(true);
    const after = await todayRecord();
    expect(after.workPeriods).toHaveLength(2);
    expect(after.workPeriods.filter((p) => p.endTime === null)).toHaveLength(1);
  });
});

describe("startWorkday: a day marked as an absence", () => {
  it.each(["VACATION", "HOLIDAY_EVE"] as const)(
    "starts on today's half %s, keeping its absence, credit and debit",
    async (recordType) => {
      const debit =
        recordType === "VACATION"
          ? ({ debitedLeaveField: "VACATION", debitedLeaveDays: 0.5 } as const)
          : null;
      const record = await absenceDay(recordType, "HALF", 264, debit);
      await startWorkday("dor", at("06:00"));

      const after = await todayRecord();
      expect(after).toMatchObject({
        id: record.id,
        recordType,
        absencePortion: "HALF",
        creditedMinutes: 264,
        debitedLeaveField: debit?.debitedLeaveField ?? null,
        debitedLeaveDays: debit?.debitedLeaveDays ?? null,
        startTime: at("06:00"),
        endTime: null,
      });
      // 528 − 264 credited = 264 minutes to work.
      expect(after.expectedEndTime).toEqual(new Date(at("06:00").getTime() + 264 * MIN));
      expect(after.workPeriods).toHaveLength(1);
    },
  );

  it("opens another period on a half day whose hours were already logged", async () => {
    const record = await absenceDay("VACATION", "HALF", 264, {
      debitedLeaveField: "VACATION",
      debitedLeaveDays: 0.5,
    });
    await prisma.dailyRecord.update({
      where: { id: record.id },
      data: { startTime: at("06:00"), endTime: at("08:00"), workedMinutes: 120 },
    });
    await createPeriod(record.id, at("06:00").toISOString(), at("08:00").toISOString());

    await startWorkday("dor", at("09:00"));
    const after = await todayRecord();
    // Still missing: 528 − 264 credited − 120 worked = 144 minutes.
    expect(after.expectedEndTime).toEqual(new Date(at("09:00").getTime() + 144 * MIN));
    expect(after.startTime).toEqual(at("06:00"));
    expect(after.workPeriods).toHaveLength(2);
  });

  it.each([
    ["HOLIDAY", 528, null],
    ["VACATION", 528, { debitedLeaveField: "VACATION", debitedLeaveDays: 1 }],
    ["HOLIDAY_EVE", 528, { debitedLeaveField: "VACATION", debitedLeaveDays: 0.5 }],
  ] as const)("refuses a full-day %s and writes nothing", async (recordType, credit, debit) => {
    await absenceDay(recordType, "FULL", credit, debit);
    const { code, details } = await refusal(startWorkday("dor", at("06:00")));
    expect(code).toBe("DAY_MARKED_AS_ABSENCE");
    expect(details.recordType).toBe(recordType);
    expect(await prisma.workPeriod.count()).toBe(0);
    expect((await todayRecord()).startTime).toBeNull();
  });
});

describe("startWorkday: Chol HaMoed hours", () => {
  // 2026-09-29 is Chol HaMoed Sukkot; Israel is UTC+3 then.
  const CHOL = new Date("2026-09-29T05:00:00Z");

  it("expects the end after the Chol HaMoed hours when they are set", async () => {
    await prisma.workSettings.update({
      where: { memberKey: "dor" },
      data: { cholHamoedRequiredMinutes: 300 },
    });
    await startWorkday("dor", CHOL);
    const record = await prisma.dailyRecord.findFirstOrThrow();
    expect(record.expectedEndTime).toEqual(new Date(CHOL.getTime() + 300 * MIN));
  });

  it("uses the daily hours on Chol HaMoed when none are set", async () => {
    await startWorkday("dor", CHOL);
    const record = await prisma.dailyRecord.findFirstOrThrow();
    expect(record.expectedEndTime).toEqual(new Date(CHOL.getTime() + 528 * MIN));
  });

  it("covers the Chol HaMoed hours minus the credit on a half day", async () => {
    await prisma.workSettings.update({
      where: { memberKey: "dor" },
      data: { cholHamoedRequiredMinutes: 300 },
    });
    await createRecord({
      workDate: new Date("2026-09-29"),
      recordType: "VACATION",
      absencePortion: "HALF",
      creditedMinutes: 150,
      debitedLeaveField: "VACATION",
      debitedLeaveDays: 0.5,
      startTime: null,
      expectedEndTime: null,
    });
    await startWorkday("dor", CHOL);
    const record = await prisma.dailyRecord.findFirstOrThrow();
    expect(record.expectedEndTime).toEqual(new Date(CHOL.getTime() + 150 * MIN));
  });
});

describe("endWorkday", () => {
  it("closes the open period and saves the day's end and worked minutes", async () => {
    await startWorkday("dor", at("06:00"));
    await endWorkday("dor", new Date(at("14:57").getTime() + 30_000));

    const record = await todayRecord();
    expect(record.endTime).toEqual(new Date(at("14:57").getTime() + 30_000));
    // Whole minutes: 8:57 and 30 seconds counts as 537.
    expect(record.workedMinutes).toBe(537);
    expect(record.workPeriods[0].endTime).toEqual(record.endTime);
  });

  it("saves the total of all periods; the day mirrors the first start and the last end", async () => {
    await startWorkday("dor", at("06:00"));
    await endWorkday("dor", at("09:00"));
    await startWorkday("dor", at("10:00"));
    await endWorkday("dor", at("11:00"));

    const record = await todayRecord();
    expect(record.workedMinutes).toBe(240);
    expect(record.startTime).toEqual(at("06:00"));
    expect(record.endTime).toEqual(at("11:00"));
    expect(record.workPeriods.every((p) => p.endTime !== null)).toBe(true);
  });

  it("keeps a half day's absence and credit", async () => {
    await absenceDay("VACATION", "HALF", 264, {
      debitedLeaveField: "VACATION",
      debitedLeaveDays: 0.5,
    });
    await startWorkday("dor", at("06:00"));
    await endWorkday("dor", at("10:00"));
    expect(await todayRecord()).toMatchObject({
      recordType: "VACATION",
      creditedMinutes: 264,
      debitedLeaveDays: 0.5,
      workedMinutes: 240,
    });
  });

  it("refuses when nothing is open or logged today", async () => {
    expect((await refusal(endWorkday("dor", at("06:00")))).code).toBe("ACTIVE_RECORD_NOT_FOUND");
  });

  it("refuses when today is already stopped, and says another period can start", async () => {
    await closedDay(["06:00", "11:00"]);
    const { code, details } = await refusal(endWorkday("dor", at("12:00")));
    expect(code).toBe("DAILY_RECORD_ALREADY_CLOSED");
    expect(details.canStartAnotherPeriod).toBe(true);
  });

  it("says no other period can start once today has 4", async () => {
    await closedDay(["06:00", "07:00"], ["08:00", "09:00"], ["10:00", "11:00"], ["12:00", "13:00"]);
    const { details } = await refusal(endWorkday("dor", at("14:00")));
    expect(details.canStartAnotherPeriod).toBe(false);
  });

  it("says no period can start on a full-day absence", async () => {
    await absenceDay("HOLIDAY", "FULL", 528);
    const { code, details } = await refusal(endWorkday("dor", at("14:00")));
    expect(code).toBe("DAILY_RECORD_ALREADY_CLOSED");
    expect(details.canStartAnotherPeriod).toBe(false);
  });

  it("refuses when the open period is on an earlier date, and leaves it open", async () => {
    const open = await createRecord({ workDate: new Date("2026-12-23") });
    await createPeriod(open.id, "2026-12-23T06:00:00Z");
    const { code, details } = await refusal(endWorkday("dor", at("06:00")));
    expect(code).toBe("PREVIOUS_RECORD_STILL_OPEN");
    expect(details.openDate).toBe("2026-12-23");
    expect(await prisma.workPeriod.count({ where: { endTime: null } })).toBe(1);
  });

  it("stops once when two stops race, and the end stays the first one", async () => {
    await startWorkday("dor", at("06:00"));
    const results = await Promise.allSettled([
      endWorkday("dor", at("10:00")),
      endWorkday("dor", at("10:00")),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(isAppError(rejected.reason, "DAILY_RECORD_ALREADY_CLOSED")).toBe(true);

    await expect(endWorkday("dor", at("10:05"))).rejects.toMatchObject({
      code: "DAILY_RECORD_ALREADY_CLOSED",
    });
    const record = await todayRecord();
    expect(record.endTime).toEqual(at("10:00"));
    expect(record.workedMinutes).toBe(240);
  });
});

describe("getTodayView", () => {
  it("shows today with no record before the first start", async () => {
    expect(await getTodayView("dor", at("06:00"))).toEqual({
      kind: "day",
      date: "2026-12-24",
      timeZone: "Asia/Jerusalem",
      requiredMinutes: 528,
      record: null,
    });
  });

  it("shows the open period and the expected end saved with it", async () => {
    await startWorkday("dor", at("06:00"));
    const view = await getTodayView("dor", at("07:00"));
    expect(view).toMatchObject({
      kind: "day",
      record: {
        recordType: "WORK",
        creditedMinutes: 0,
        expectedEndTime: new Date(at("06:00").getTime() + 528 * MIN),
        periods: [{ startTime: at("06:00"), endTime: null }],
      },
    });
  });

  it("shows a stopped day's periods, with no expected end", async () => {
    await closedDay(["06:00", "09:00"], ["10:00", "11:00"]);
    const view = await getTodayView("dor", at("12:00"));
    expect(view).toMatchObject({
      kind: "day",
      record: {
        expectedEndTime: null,
        periods: [
          { startTime: at("06:00"), endTime: at("09:00") },
          { startTime: at("10:00"), endTime: at("11:00") },
        ],
      },
    });
  });

  it("shows a full-day absence", async () => {
    await absenceDay("HOLIDAY", "FULL", 528);
    expect(await getTodayView("dor", at("06:00"))).toMatchObject({
      kind: "day",
      record: { recordType: "HOLIDAY", absencePortion: "FULL", creditedMinutes: 528, periods: [] },
    });
  });

  it("shows only the earlier open day while it is open", async () => {
    const open = await createRecord({ workDate: new Date("2026-12-23") });
    await createPeriod(open.id, "2026-12-23T06:00:00Z");
    expect(await getTodayView("dor", at("06:00"))).toEqual({
      kind: "previousDayOpen",
      date: "2026-12-24",
      timeZone: "Asia/Jerusalem",
      openDate: "2026-12-23",
    });
  });

  it("requires the Chol HaMoed hours on Chol HaMoed", async () => {
    await prisma.workSettings.update({
      where: { memberKey: "dor" },
      data: { cholHamoedRequiredMinutes: 300 },
    });
    const view = await getTodayView("dor", new Date("2026-09-29T05:00:00Z"));
    expect(view).toMatchObject({ kind: "day", requiredMinutes: 300 });
  });
});
