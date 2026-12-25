import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { isAppError, type ErrorCode, type ErrorDetails } from "@/modules/errors";
import {
  addWorkPeriod,
  deleteWorkPeriod,
  editWorkPeriod,
  getDayView,
  getDaysScreen,
  getMonthMarks,
  logHours,
  markAbsence,
  setEndHour,
  setStartAndEndHours,
} from "@/modules/workday/edit-day";
import { createMember, createPeriod, createRecord, createSettings, resetDatabase } from "./helpers";

// The bot's /record and /edit scenarios (EditWorkdayService.test.ts and its integration
// tests), against the test database. 2026-12-20 is a Sunday; Israel is UTC+2 then, so
// 08:00 there is 06:00Z. Settings: 8:48 a day (528 minutes), balances 10 and 5.

const DATE = "2026-12-20";
const WORK_DATE = new Date(DATE);
const MIN = 60_000;
/** The moment of an Israel time on DATE. */
const il = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return new Date(Date.UTC(2026, 11, 20, h - 2, m));
};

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

function day() {
  return prisma.dailyRecord.findUnique({
    where: { memberKey_workDate: { memberKey: "dor", workDate: WORK_DATE } },
    include: { workPeriods: { orderBy: { startTime: "asc" } } },
  });
}

async function balances() {
  const settings = await prisma.workSettings.findUniqueOrThrow({ where: { memberKey: "dor" } });
  return { vacation: settings.vacationBalance, sick: settings.sickBalance };
}

/** A closed work day with periods given as Israel "HH:mm" pairs. */
async function closedDay(...periods: [string, string][]) {
  await setStartAndEndHours("dor", DATE, ...periods[0]);
  for (const period of periods.slice(1)) await addWorkPeriod("dor", DATE, ...period);
  return (await day())!;
}

/** An open work day that started at 08:00, maybe after closed periods. */
async function openDay(...closed: [string, string][]) {
  const record = await createRecord({
    workDate: WORK_DATE,
    startTime: il(closed[0]?.[0] ?? "08:00"),
    endTime: null,
  });
  for (const [start, end] of closed) {
    await createPeriod(record.id, il(start).toISOString(), il(end).toISOString());
  }
  await createPeriod(record.id, il(closed.length ? "14:00" : "08:00").toISOString());
  return record;
}

beforeEach(async () => {
  await resetDatabase();
  await createMember();
  // The accrual is already caught up, so the balances below are exactly these.
  await createSettings({
    vacationBalance: 10,
    sickBalance: 5,
    accrualAnchorAt: new Date(),
    accrualAppliedThrough: new Date(),
  });
});

afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

describe("getDayView: the state and the changes it allows", () => {
  it("no record: set the hours, or mark an absence", async () => {
    expect(await getDayView("dor", DATE)).toMatchObject({
      state: "NO_RECORD",
      record: null,
      periods: [],
      requiredMinutes: 528,
      actions: ["SET_START_AND_END_HOURS", "MARK_ABSENCE"],
    });
  });

  it("an open work day: set its end, the whole day, or an absence; no period changes", async () => {
    await openDay();
    const view = await getDayView("dor", DATE, il("10:00"));
    expect(view).toMatchObject({
      state: "OPEN_WORK_RECORD",
      actions: ["SET_END_HOUR", "SET_START_AND_END_HOURS", "MARK_ABSENCE"],
    });
    // The open period counts up to the moment of reading.
    expect(view.record?.workedMinutes).toBe(120);
  });

  it("a closed work day: the whole day, add, edit, delete, or an absence", async () => {
    await closedDay(["08:00", "12:00"]);
    expect(await getDayView("dor", DATE)).toMatchObject({
      state: "CLOSED_WORK_RECORD",
      actions: [
        "SET_START_AND_END_HOURS",
        "ADD_WORK_PERIOD",
        "EDIT_WORK_PERIOD",
        "DELETE_WORK_PERIOD",
        "MARK_ABSENCE",
      ],
      record: { recordType: "WORK", workedMinutes: 240 },
    });
  });

  it("stops offering to add a period once the day has 4", async () => {
    await closedDay(["08:00", "09:00"], ["10:00", "11:00"], ["12:00", "13:00"], ["14:00", "15:00"]);
    expect((await getDayView("dor", DATE)).actions).not.toContain("ADD_WORK_PERIOD");
  });

  it("a full-day absence: hours instead, or another absence", async () => {
    await markAbsence("dor", DATE, "SICK", "FULL");
    expect(await getDayView("dor", DATE)).toMatchObject({
      state: "ABSENCE_RECORD",
      actions: ["SET_START_AND_END_HOURS", "MARK_ABSENCE"],
      record: { recordType: "SICK", absencePortion: "FULL", creditedMinutes: 528 },
    });
  });

  it("a half day without hours: log them, change it, or make it a work day", async () => {
    await markAbsence("dor", DATE, "VACATION", "HALF");
    expect(await getDayView("dor", DATE)).toMatchObject({
      state: "HALF_DAY_RECORD",
      actions: ["LOG_HOURS", "MARK_ABSENCE", "CONVERT_TO_WORK"],
    });
  });

  it("a half day with hours also offers the period changes", async () => {
    await markAbsence("dor", DATE, "VACATION", "HALF");
    await logHours("dor", DATE, "13:00", "17:00");
    expect((await getDayView("dor", DATE)).actions).toEqual([
      "LOG_HOURS",
      "ADD_WORK_PERIOD",
      "EDIT_WORK_PERIOD",
      "DELETE_WORK_PERIOD",
      "MARK_ABSENCE",
      "CONVERT_TO_WORK",
    ]);
  });

  it("a half day with an open period: set its end, log as one, change it, or a work day", async () => {
    const record = await createRecord({
      workDate: WORK_DATE,
      recordType: "VACATION",
      absencePortion: "HALF",
      creditedMinutes: 264,
      debitedLeaveField: "VACATION",
      debitedLeaveDays: 0.5,
      startTime: il("13:00"),
      endTime: null,
    });
    await createPeriod(record.id, il("13:00").toISOString());
    expect(await getDayView("dor", DATE)).toMatchObject({
      state: "HALF_DAY_OPEN_RECORD",
      actions: ["SET_END_HOUR", "LOG_HOURS", "MARK_ABSENCE", "CONVERT_TO_WORK"],
    });
  });

  it("requires the Chol HaMoed hours on Chol HaMoed", async () => {
    await prisma.workSettings.update({
      where: { memberKey: "dor" },
      data: { cholHamoedRequiredMinutes: 300 },
    });
    expect((await getDayView("dor", "2026-09-29")).requiredMinutes).toBe(300);
  });

  it("refuses a date that does not exist", async () => {
    expect((await refusal(getDayView("dor", "2026-02-30"))).code).toBe("INVALID_DATE_FORMAT");
  });
});

describe("getMonthMarks", () => {
  it("marks the month's work days and absences, and nothing outside it", async () => {
    await setStartAndEndHours("dor", "2026-12-01", "08:00", "17:00");
    await markAbsence("dor", "2026-12-31", "HOLIDAY");
    await setStartAndEndHours("dor", "2026-11-30", "08:00", "17:00");
    await setStartAndEndHours("dor", "2027-01-01", "08:00", "17:00");
    expect(await getMonthMarks("dor", "2026-12")).toEqual([
      { date: "2026-12-01", kind: "work" },
      { date: "2026-12-31", kind: "absence" },
    ]);
  });
});

describe("getDaysScreen: the month and the date from the address", () => {
  // 2026-12-24 10:00 in Israel.
  const NOW = new Date("2026-12-24T08:00:00Z");

  it("opens on today, in today's month", async () => {
    const screen = await getDaysScreen("dor", {}, NOW);
    expect(screen).toMatchObject({ today: "2026-12-24", month: "2026-12" });
    expect(screen.day.date).toBe("2026-12-24");
    expect(screen.workdays).toEqual([0, 1, 2, 3, 4]);
  });

  it("opens a date in its month, with the month's marks", async () => {
    await setStartAndEndHours("dor", "2026-11-03", "08:00", "17:00");
    const screen = await getDaysScreen("dor", { date: "2026-11-03" }, NOW);
    expect(screen.month).toBe("2026-11");
    expect(screen.day).toMatchObject({ date: "2026-11-03", state: "CLOSED_WORK_RECORD" });
    expect(screen.marks).toEqual([{ date: "2026-11-03", kind: "work" }]);
  });

  it("opens another month on its first day", async () => {
    const screen = await getDaysScreen("dor", { month: "2027-02" }, NOW);
    expect(screen).toMatchObject({ month: "2027-02", today: "2026-12-24" });
    expect(screen.day.date).toBe("2027-02-01");
  });

  it("ignores a date outside the month, and anything that is not a date", async () => {
    expect(
      (await getDaysScreen("dor", { month: "2027-02", date: "2026-12-05" }, NOW)).day.date,
    ).toBe("2027-02-01");
    for (const query of [
      { date: "2026-02-30" },
      { date: "24-12" },
      { month: "2026-13" },
      { month: "x", date: "y" },
    ]) {
      const screen = await getDaysScreen("dor", query, NOW);
      expect(screen, JSON.stringify(query)).toMatchObject({ month: "2026-12" });
      expect(screen.day.date).toBe("2026-12-24");
    }
  });
});

describe("setEndHour", () => {
  it("closes the open period on the edited date, and saves the day's total", async () => {
    await openDay();
    await setEndHour("dor", DATE, "17:00");
    const record = await day();
    expect(record).toMatchObject({ endTime: il("17:00"), workedMinutes: 540 });
    expect(record!.workPeriods[0].endTime).toEqual(il("17:00"));
  });

  it("closes only the open period, and saves the total of all periods", async () => {
    await openDay(["08:00", "12:00"]);
    await setEndHour("dor", DATE, "16:30");
    expect(await day()).toMatchObject({ endTime: il("16:30"), workedMinutes: 240 + 150 });
  });

  it("refuses an end before the open period's start, even after the day's first start", async () => {
    await openDay(["08:00", "12:00"]);
    expect((await refusal(setEndHour("dor", DATE, "13:00"))).code).toBe("INVALID_TIME_RANGE");
    expect((await day())!.endTime).toBeNull();
  });

  it.each(["25:00", "17:70", "5:00", "1700"])("refuses the time %s", async (time) => {
    await openDay();
    expect((await refusal(setEndHour("dor", DATE, time))).code).toBe("INVALID_TIME_FORMAT");
  });

  it("refuses a day with no open period", async () => {
    expect((await refusal(setEndHour("dor", DATE, "17:00"))).code).toBe("CONFLICT");
    await closedDay(["08:00", "12:00"]);
    expect((await refusal(setEndHour("dor", DATE, "17:00"))).code).toBe("CONFLICT");
  });

  it("closes a half day's open period, keeping its credit", async () => {
    const record = await createRecord({
      workDate: WORK_DATE,
      recordType: "HOLIDAY_EVE",
      absencePortion: "HALF",
      creditedMinutes: 264,
      startTime: il("08:00"),
      endTime: null,
    });
    await createPeriod(record.id, il("08:00").toISOString());
    await setEndHour("dor", DATE, "12:00");
    expect(await day()).toMatchObject({
      recordType: "HOLIDAY_EVE",
      creditedMinutes: 264,
      workedMinutes: 240,
      endTime: il("12:00"),
    });
  });
});

describe("setStartAndEndHours", () => {
  it("creates a closed WORK day of one period, expected to end after the required time", async () => {
    await setStartAndEndHours("dor", DATE, "08:15", "17:30");
    const record = await day();
    expect(record).toMatchObject({
      recordType: "WORK",
      absencePortion: null,
      startTime: il("08:15"),
      endTime: il("17:30"),
      workedMinutes: 555,
      creditedMinutes: 0,
      expectedEndTime: new Date(il("08:15").getTime() + 528 * MIN),
    });
    expect(record!.workPeriods).toHaveLength(1);
  });

  it("replaces every period of a closed day with one", async () => {
    await closedDay(["08:00", "09:00"], ["10:00", "11:00"]);
    await setStartAndEndHours("dor", DATE, "07:00", "16:00");
    const record = await day();
    expect(record!.workPeriods.map((p) => [p.startTime, p.endTime])).toEqual([
      [il("07:00"), il("16:00")],
    ]);
    expect(record!.workedMinutes).toBe(540);
  });

  it("replaces an open day", async () => {
    await openDay();
    await setStartAndEndHours("dor", DATE, "08:00", "16:00");
    expect(await day()).toMatchObject({ endTime: il("16:00"), workedMinutes: 480 });
  });

  it("refuses an end before the start, and the times of 25:00 and 17:70", async () => {
    expect((await refusal(setStartAndEndHours("dor", DATE, "17:30", "09:00"))).code).toBe(
      "INVALID_TIME_RANGE",
    );
    expect((await refusal(setStartAndEndHours("dor", DATE, "25:00", "26:00"))).code).toBe(
      "INVALID_TIME_FORMAT",
    );
    expect((await refusal(setStartAndEndHours("dor", DATE, "08:00", "17:70"))).code).toBe(
      "INVALID_TIME_FORMAT",
    );
    expect(await day()).toBeNull();
  });

  it("gives back what an absence debited, and clears its credit", async () => {
    await markAbsence("dor", DATE, "VACATION", "FULL");
    expect(await balances()).toEqual({ vacation: 9, sick: 5 });

    const result = await setStartAndEndHours("dor", DATE, "08:00", "17:00");
    expect(result.refund).toEqual({ field: "VACATION", days: 1, balance: 10 });
    expect(await balances()).toEqual({ vacation: 10, sick: 5 });
    expect(await day()).toMatchObject({
      recordType: "WORK",
      creditedMinutes: 0,
      debitedLeaveField: null,
      debitedLeaveDays: null,
    });
  });

  it("is not offered on a half day, where turning it into a work day is", async () => {
    await markAbsence("dor", DATE, "VACATION", "HALF");
    expect((await refusal(setStartAndEndHours("dor", DATE, "08:00", "17:00"))).code).toBe(
      "CONFLICT",
    );
    const result = await setStartAndEndHours("dor", DATE, "08:00", "17:00", "CONVERT_TO_WORK");
    expect(result.refund).toEqual({ field: "VACATION", days: 0.5, balance: 10 });
    expect(await day()).toMatchObject({ recordType: "WORK", absencePortion: null });
  });

  it("catches the monthly accrual up first", async () => {
    await prisma.workSettings.update({
      where: { memberKey: "dor" },
      data: {
        accrualAnchorAt: new Date("2026-09-15T10:00:00Z"),
        accrualAppliedThrough: new Date("2026-08-31T21:00:00Z"),
      },
    });
    await setStartAndEndHours("dor", DATE, "08:00", "17:00");
    expect((await balances()).vacation).toBeGreaterThan(10);
  });

  it("expects the end after the Chol HaMoed hours on Chol HaMoed", async () => {
    await prisma.workSettings.update({
      where: { memberKey: "dor" },
      data: { cholHamoedRequiredMinutes: 300 },
    });
    await setStartAndEndHours("dor", "2026-09-29", "08:00", "14:00");
    const record = await prisma.dailyRecord.findFirstOrThrow();
    // Israel is UTC+3 in September.
    expect(record.expectedEndTime).toEqual(new Date("2026-09-29T10:00:00Z"));
  });
});

describe("logHours (on a half day)", () => {
  it("logs the hours and keeps the absence, its credit and its debit", async () => {
    await markAbsence("dor", DATE, "VACATION", "HALF");
    await logHours("dor", DATE, "13:00", "17:30");
    const record = await day();
    expect(record).toMatchObject({
      recordType: "VACATION",
      absencePortion: "HALF",
      creditedMinutes: 264,
      debitedLeaveDays: 0.5,
      workedMinutes: 270,
      startTime: il("13:00"),
      endTime: il("17:30"),
      // 528 required − 264 credited.
      expectedEndTime: new Date(il("13:00").getTime() + 264 * MIN),
    });
    expect(record!.workPeriods).toHaveLength(1);
    expect(await balances()).toEqual({ vacation: 9.5, sick: 5 });
  });

  it("replaces hours already logged", async () => {
    await markAbsence("dor", DATE, "VACATION", "HALF");
    await logHours("dor", DATE, "08:00", "09:00");
    await addWorkPeriod("dor", DATE, "10:00", "11:00");
    await logHours("dor", DATE, "13:00", "14:00");
    const record = await day();
    expect(record!.workPeriods).toHaveLength(1);
    expect(record!.workedMinutes).toBe(60);
  });

  it("is allowed while a half day's period is open", async () => {
    const record = await createRecord({
      workDate: WORK_DATE,
      recordType: "HOLIDAY_EVE",
      absencePortion: "HALF",
      creditedMinutes: 264,
      startTime: il("08:00"),
      endTime: null,
    });
    await createPeriod(record.id, il("08:00").toISOString());
    await logHours("dor", DATE, "08:00", "12:00");
    expect(await day()).toMatchObject({ endTime: il("12:00"), workedMinutes: 240 });
  });

  it.each([
    ["no record", async () => {}],
    ["a work day", () => setStartAndEndHours("dor", DATE, "08:00", "17:00")],
    ["a full-day absence", () => markAbsence("dor", DATE, "HOLIDAY")],
  ])("refuses %s", async (_, setUp) => {
    await setUp();
    expect((await refusal(logHours("dor", DATE, "08:00", "12:00"))).code).toBe("CONFLICT");
  });

  it("covers the Chol HaMoed hours minus the credit", async () => {
    await prisma.workSettings.update({
      where: { memberKey: "dor" },
      data: { cholHamoedRequiredMinutes: 300 },
    });
    await markAbsence("dor", "2026-09-29", "VACATION", "HALF");
    await logHours("dor", "2026-09-29", "08:00", "10:30");
    const record = await prisma.dailyRecord.findFirstOrThrow();
    expect(record.creditedMinutes).toBe(150);
    expect(record.expectedEndTime).toEqual(new Date("2026-09-29T07:30:00Z"));
  });
});

describe("addWorkPeriod", () => {
  it("adds a period; the day's first start, last end and total follow", async () => {
    await closedDay(["08:00", "12:00"]);
    await addWorkPeriod("dor", DATE, "13:00", "17:30");
    expect(await day()).toMatchObject({
      startTime: il("08:00"),
      endTime: il("17:30"),
      workedMinutes: 240 + 270,
    });
  });

  it("puts a period added before the others first", async () => {
    await closedDay(["10:00", "12:00"]);
    await addWorkPeriod("dor", DATE, "07:00", "08:00");
    const record = await day();
    expect(record!.workPeriods.map((p) => p.startTime)).toEqual([il("07:00"), il("10:00")]);
    expect(record!.startTime).toEqual(il("07:00"));
    expect(record!.expectedEndTime).toEqual(new Date(il("07:00").getTime() + 528 * MIN));
  });

  it("accepts a period that starts exactly when another ends", async () => {
    await closedDay(["08:00", "12:00"]);
    await addWorkPeriod("dor", DATE, "12:00", "13:00");
    expect((await day())!.workPeriods).toHaveLength(2);
  });

  it("refuses an overlap, naming the period, and writes nothing", async () => {
    await closedDay(["08:00", "12:00"], ["13:00", "15:00"]);
    const { code, details } = await refusal(addWorkPeriod("dor", DATE, "14:00", "16:00"));
    expect(code).toBe("INVALID_TIME_RANGE");
    expect(details).toEqual({ overlapsPeriod: 2, overlapsRange: "13:00–15:00" });
    expect((await day())!.workPeriods).toHaveLength(2);
  });

  it("refuses an end before the start", async () => {
    await closedDay(["08:00", "12:00"]);
    expect((await refusal(addWorkPeriod("dor", DATE, "15:00", "14:00"))).code).toBe(
      "INVALID_TIME_RANGE",
    );
  });

  it("refuses a fifth period", async () => {
    await closedDay(["08:00", "09:00"], ["10:00", "11:00"], ["12:00", "13:00"], ["14:00", "15:00"]);
    const { code, details } = await refusal(addWorkPeriod("dor", DATE, "16:00", "17:00"));
    expect(code).toBe("WORK_PERIOD_LIMIT_REACHED");
    expect(details.max).toBe(4);
  });

  it("refuses a date without hours, and an open day", async () => {
    expect((await refusal(addWorkPeriod("dor", DATE, "16:00", "17:00"))).code).toBe("CONFLICT");
    await openDay();
    expect((await refusal(addWorkPeriod("dor", DATE, "16:00", "17:00"))).code).toBe("CONFLICT");
  });

  it("adds to a half day with hours, keeping its credit in the expected end", async () => {
    await markAbsence("dor", DATE, "VACATION", "HALF");
    await logHours("dor", DATE, "08:00", "10:00");
    await addWorkPeriod("dor", DATE, "11:00", "12:00");
    expect(await day()).toMatchObject({
      workedMinutes: 180,
      creditedMinutes: 264,
      expectedEndTime: new Date(il("08:00").getTime() + 264 * MIN),
    });
  });
});

describe("editWorkPeriod", () => {
  it("changes one period's times, and the day's total", async () => {
    const record = await closedDay(["08:00", "12:00"], ["13:00", "15:00"]);
    await editWorkPeriod("dor", DATE, record.workPeriods[1].id, "13:00", "17:00");
    expect(await day()).toMatchObject({ endTime: il("17:00"), workedMinutes: 240 + 240 });
  });

  it("may overlap the period's own old times, but not another period", async () => {
    const record = await closedDay(["08:00", "12:00"], ["13:00", "15:00"]);
    await editWorkPeriod("dor", DATE, record.workPeriods[0].id, "07:00", "12:30");
    const { code, details } = await refusal(
      editWorkPeriod("dor", DATE, record.workPeriods[0].id, "07:00", "13:30"),
    );
    expect(code).toBe("INVALID_TIME_RANGE");
    expect(details.overlapsPeriod).toBe(2);
  });

  it("sorts the periods again when an edit moves one before another", async () => {
    const record = await closedDay(["08:00", "09:00"], ["13:00", "15:00"]);
    await editWorkPeriod("dor", DATE, record.workPeriods[1].id, "06:00", "07:00");
    const after = await day();
    expect(after!.workPeriods.map((p) => p.startTime)).toEqual([il("06:00"), il("08:00")]);
    expect(after).toMatchObject({ startTime: il("06:00"), endTime: il("09:00") });
  });

  it("refuses a period that is no longer on the day", async () => {
    await closedDay(["08:00", "12:00"]);
    expect(
      (await refusal(editWorkPeriod("dor", DATE, crypto.randomUUID(), "08:00", "09:00"))).code,
    ).toBe("CONFLICT");
  });
});

describe("deleteWorkPeriod", () => {
  it("deletes one period; the day follows the rest", async () => {
    const record = await closedDay(["08:00", "12:00"], ["13:00", "15:00"]);
    const result = await deleteWorkPeriod("dor", DATE, record.workPeriods[0].id);
    expect(result.dayDeleted).toBe(false);
    expect(await day()).toMatchObject({
      startTime: il("13:00"),
      endTime: il("15:00"),
      workedMinutes: 120,
    });
  });

  it("deletes the whole work day with its last period", async () => {
    const record = await closedDay(["08:00", "12:00"]);
    const result = await deleteWorkPeriod("dor", DATE, record.workPeriods[0].id);
    expect(result.dayDeleted).toBe(true);
    expect(await day()).toBeNull();
    expect(await prisma.workPeriod.count()).toBe(0);
  });

  it("keeps a half day's absence and debit when its last period goes", async () => {
    await markAbsence("dor", DATE, "VACATION", "HALF");
    await logHours("dor", DATE, "13:00", "17:00");
    const { workPeriods } = (await day())!;
    const result = await deleteWorkPeriod("dor", DATE, workPeriods[0].id);
    expect(result.dayDeleted).toBe(false);
    expect(await day()).toMatchObject({
      recordType: "VACATION",
      absencePortion: "HALF",
      debitedLeaveDays: 0.5,
      startTime: null,
      endTime: null,
      expectedEndTime: null,
      workedMinutes: 0,
      workPeriods: [],
    });
    expect(await balances()).toEqual({ vacation: 9.5, sick: 5 });
  });

  it("refuses while a period is open", async () => {
    await openDay(["08:00", "12:00"]);
    const { workPeriods } = (await day())!;
    expect((await refusal(deleteWorkPeriod("dor", DATE, workPeriods[0].id))).code).toBe("CONFLICT");
  });
});

describe("markAbsence: credit and portion", () => {
  it.each([
    ["SICK", "FULL", "FULL", 528],
    ["VACATION", "FULL", "FULL", 528],
    ["VACATION", "HALF", "HALF", 264],
    ["SICK", "HALF", "HALF", 264],
    ["HOLIDAY", undefined, "FULL", 528],
    ["ELECTION", undefined, "FULL", 528],
    ["HOLIDAY_EVE", undefined, "HALF", 264],
    ["HOLIDAY_EVE", "FULL", "FULL", 528],
    ["UNPAID_ABSENCE", undefined, "FULL", 0],
    // Types that can't be split are saved as FULL, whatever was asked.
    ["HOLIDAY", "HALF", "FULL", 528],
  ] as const)("%s %s: saved as %s, credits %i minutes", async (type, portion, saved, credit) => {
    await markAbsence("dor", DATE, type, portion);
    expect(await day()).toMatchObject({
      recordType: type,
      absencePortion: saved,
      creditedMinutes: credit,
      startTime: null,
      endTime: null,
      workedMinutes: 0,
    });
  });

  it.each(["VACATION", "SICK"] as const)(
    "requires a portion for %s, and writes nothing",
    async (type) => {
      expect((await refusal(markAbsence("dor", DATE, type))).code).toBe("VALIDATION_ERROR");
      expect(await day()).toBeNull();
      expect(await balances()).toEqual({ vacation: 10, sick: 5 });
    },
  );

  it("credits the Chol HaMoed hours, and still debits a whole day", async () => {
    await prisma.workSettings.update({
      where: { memberKey: "dor" },
      data: { cholHamoedRequiredMinutes: 300 },
    });
    await markAbsence("dor", "2026-09-29", "VACATION", "FULL");
    await markAbsence("dor", "2026-09-30", "VACATION", "HALF");
    const records = await prisma.dailyRecord.findMany({ orderBy: { workDate: "asc" } });
    expect(records.map((r) => r.creditedMinutes)).toEqual([300, 150]);
    expect(await balances()).toEqual({ vacation: 8.5, sick: 5 });
  });
});

describe("markAbsence: debits and refunds", () => {
  it.each([
    ["VACATION", "FULL", { vacation: 9, sick: 5 }],
    ["VACATION", "HALF", { vacation: 9.5, sick: 5 }],
    ["SICK", "FULL", { vacation: 10, sick: 4 }],
    ["SICK", "HALF", { vacation: 10, sick: 4.5 }],
    ["HOLIDAY_EVE", "FULL", { vacation: 9.5, sick: 5 }],
    ["HOLIDAY_EVE", "HALF", { vacation: 10, sick: 5 }],
    ["HOLIDAY", undefined, { vacation: 10, sick: 5 }],
    ["ELECTION", undefined, { vacation: 10, sick: 5 }],
    ["UNPAID_ABSENCE", undefined, { vacation: 10, sick: 5 }],
  ] as const)("%s %s leaves the balances at %o", async (type, portion, expected) => {
    await markAbsence("dor", DATE, type, portion);
    expect(await balances()).toEqual(expected);
  });

  it("says what it debited, and the balance after", async () => {
    const result = await markAbsence("dor", DATE, "VACATION", "FULL");
    expect(result).toEqual({
      refund: null,
      debit: { field: "VACATION", days: 1, balance: 9 },
      dayDeleted: false,
    });
  });

  it("gives the old debit back and takes the new one, across balances (VACATION → SICK)", async () => {
    await markAbsence("dor", DATE, "VACATION", "FULL");
    const result = await markAbsence("dor", DATE, "SICK", "FULL");
    expect(result.refund).toEqual({ field: "VACATION", days: 1, balance: 10 });
    expect(result.debit).toEqual({ field: "SICK", days: 1, balance: 4 });
    expect(await balances()).toEqual({ vacation: 10, sick: 4 });
    expect(await day()).toMatchObject({ debitedLeaveField: "SICK", debitedLeaveDays: 1 });
  });

  it("nets out on the same balance (VACATION 1 → VACATION 0.5)", async () => {
    await markAbsence("dor", DATE, "VACATION", "FULL");
    const result = await markAbsence("dor", DATE, "VACATION", "HALF");
    expect(result.refund).toEqual({ field: "VACATION", days: 1, balance: 9.5 });
    expect(result.debit).toEqual({ field: "VACATION", days: 0.5, balance: 9.5 });
    expect(await balances()).toEqual({ vacation: 9.5, sick: 5 });
  });

  it("never stacks two debits on one day, when the same absence is marked again", async () => {
    await markAbsence("dor", DATE, "VACATION", "FULL");
    await markAbsence("dor", DATE, "VACATION", "FULL");
    expect(await balances()).toEqual({ vacation: 9, sick: 5 });
  });

  it("gives the debit back with no new one (VACATION → HOLIDAY, → UNPAID_ABSENCE)", async () => {
    await markAbsence("dor", DATE, "VACATION", "FULL");
    const result = await markAbsence("dor", DATE, "HOLIDAY");
    expect(result).toMatchObject({ debit: null, refund: { field: "VACATION", days: 1 } });
    await markAbsence("dor", DATE, "VACATION", "HALF");
    await markAbsence("dor", DATE, "UNPAID_ABSENCE");
    expect(await balances()).toEqual({ vacation: 10, sick: 5 });
    expect(await day()).toMatchObject({ debitedLeaveField: null, debitedLeaveDays: null });
  });

  it("lets a balance go below 0", async () => {
    await prisma.workSettings.update({ where: { memberKey: "dor" }, data: { sickBalance: 0 } });
    await markAbsence("dor", DATE, "SICK", "FULL");
    expect((await balances()).sick).toBe(-1);
  });

  it("catches the monthly accrual up before debiting", async () => {
    await prisma.workSettings.update({
      where: { memberKey: "dor" },
      data: {
        accrualAnchorAt: new Date("2026-09-15T10:00:00Z"),
        accrualAppliedThrough: new Date("2026-08-31T21:00:00Z"),
      },
    });
    const result = await markAbsence("dor", DATE, "VACATION", "FULL");
    // At least three months of 1 day were added before the debit.
    expect(result.debit!.balance).toBeGreaterThanOrEqual(12);
  });

  it("a chain of changes ends with the balances it started with (VACATION → SICK → work)", async () => {
    await markAbsence("dor", DATE, "VACATION", "FULL");
    await markAbsence("dor", DATE, "SICK", "HALF");
    await logHours("dor", DATE, "13:00", "17:00");
    await setStartAndEndHours("dor", DATE, "08:00", "17:00", "CONVERT_TO_WORK");
    expect(await balances()).toEqual({ vacation: 10, sick: 5 });
  });
});

describe("markAbsence: the hours of the day", () => {
  it("keeps the hours when a work day becomes a half vacation day", async () => {
    await closedDay(["08:00", "12:00"], ["13:00", "14:00"]);
    await markAbsence("dor", DATE, "VACATION", "HALF");
    const record = await day();
    expect(record).toMatchObject({
      recordType: "VACATION",
      startTime: il("08:00"),
      endTime: il("14:00"),
      workedMinutes: 300,
      creditedMinutes: 264,
      expectedEndTime: new Date(il("08:00").getTime() + 264 * MIN),
    });
    expect(record!.workPeriods).toHaveLength(2);
  });

  it("keeps an open period open when the day becomes a half day", async () => {
    await openDay();
    await markAbsence("dor", DATE, "HOLIDAY_EVE", "HALF");
    const record = await day();
    expect(record).toMatchObject({ endTime: null, workedMinutes: null, startTime: il("08:00") });
    expect(record!.workPeriods.filter((p) => p.endTime === null)).toHaveLength(1);
  });

  it("keeps the hours, and gives the debit back, when a half vacation becomes a holiday eve", async () => {
    await markAbsence("dor", DATE, "VACATION", "HALF");
    await logHours("dor", DATE, "13:00", "17:00");
    const result = await markAbsence("dor", DATE, "HOLIDAY_EVE", "HALF");
    expect(result.refund).toMatchObject({ field: "VACATION", days: 0.5 });
    expect(await day()).toMatchObject({ workedMinutes: 240, debitedLeaveField: null });
  });

  it("clears the hours and the periods when the day becomes a full-day absence", async () => {
    await closedDay(["08:00", "12:00"], ["13:00", "14:00"]);
    await markAbsence("dor", DATE, "SICK", "FULL");
    expect(await day()).toMatchObject({
      startTime: null,
      endTime: null,
      expectedEndTime: null,
      workedMinutes: 0,
      workPeriods: [],
    });
  });
});

describe("the workday lock", () => {
  it("never stacks debits when the same absence is marked twice at once", async () => {
    await Promise.all([
      markAbsence("dor", DATE, "VACATION", "FULL"),
      markAbsence("dor", DATE, "VACATION", "FULL"),
    ]);
    expect(await balances()).toEqual({ vacation: 9, sick: 5 });
  });
});
