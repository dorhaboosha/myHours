import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { createMember, createPeriod, createRecord, createSettings, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

describe("connection", () => {
  it("uses the test database, not the development one", async () => {
    const [row] = await prisma.$queryRaw<{ db: string }[]>`select current_database() as db`;
    expect(row.db).toBe("myhours_test");
  });

  it("stores times with their time zone, and work dates as plain dates", async () => {
    const rows = await prisma.$queryRaw<{ column: string; type: string }[]>`
      select column_name as column, data_type as type from information_schema.columns
      where table_name = 'daily_record'
        and column_name in ('workDate', 'startTime', 'endTime')
      order by column_name`;
    expect(rows).toEqual([
      { column: "endTime", type: "timestamp with time zone" },
      { column: "startTime", type: "timestamp with time zone" },
      { column: "workDate", type: "date" },
    ]);
  });

  it("reads a work date back as the same calendar day", async () => {
    await createMember();
    for (const day of ["2026-01-01", "2026-03-27", "2026-10-25", "2026-12-31"]) {
      const saved = await createRecord({ workDate: new Date(day), startTime: null, endTime: null });
      const read = await prisma.dailyRecord.findUniqueOrThrow({ where: { id: saved.id } });
      expect(read.workDate.toISOString().slice(0, 10)).toBe(day);
    }
  });
});

describe("member", () => {
  it("has a key that works in env var names", async () => {
    await expect(prisma.member.create({ data: { key: "Dor" } })).rejects.toThrow(
      /member_key_check/,
    );
  });

  it("can't be deleted", async () => {
    await createMember();
    await expect(prisma.member.delete({ where: { key: "dor" } })).rejects.toThrow(
      /can't be deleted/,
    );
  });
});

describe("work settings", () => {
  beforeEach(createMember);

  it("save the bot's defaults, with zero balances", async () => {
    expect(await createSettings()).toMatchObject({
      dailyRequiredMinutes: 528,
      cholHamoedRequiredMinutes: null,
      workdays: [0, 1, 2, 3, 4],
      vacationBalance: 0,
      sickBalance: 0,
      accrualAnchorAt: null,
      accrualAppliedThrough: null,
    });
  });

  it("require a positive number of daily minutes", async () => {
    await expect(createSettings({ dailyRequiredMinutes: 0 })).rejects.toThrow(
      /work_settings_daily_required_check/,
    );
  });

  it("have Chol HaMoed minutes that are positive, or none (same as a normal day)", async () => {
    await expect(createSettings({ cholHamoedRequiredMinutes: 0 })).rejects.toThrow(
      /work_settings_chol_hamoed_required_check/,
    );
    expect(
      (await createSettings({ cholHamoedRequiredMinutes: 420 })).cholHamoedRequiredMinutes,
    ).toBe(420);
  });

  it("have a time zone", async () => {
    await expect(createSettings({ timeZone: " " })).rejects.toThrow(
      /work_settings_time_zone_check/,
    );
  });

  it.each([[[]], [[7]], [[-1]], [[0, 8]]])("refuse the workdays %j", async (workdays) => {
    await expect(createSettings({ workdays })).rejects.toThrow(/work_settings_workdays_check/);
  });

  it("refuse a null workday", async () => {
    await createSettings();
    await expect(
      prisma.$executeRaw`update work_settings set workdays = array[0, null]::int[]`,
    ).rejects.toThrow(/work_settings_workdays_check/);
  });

  it("refuse a negative accrual rate, but allow a negative balance", async () => {
    await expect(createSettings({ sickAccrualRate: -1 })).rejects.toThrow(
      /work_settings_accrual_rates_check/,
    );
    expect(await createSettings({ vacationBalance: -2.5 })).toMatchObject({
      vacationBalance: -2.5,
    });
  });

  it("write the accrual bookkeeping as a pair", async () => {
    await expect(createSettings({ accrualAnchorAt: new Date("2026-06-13") })).rejects.toThrow(
      /work_settings_accrual_pair_check/,
    );
  });
});

describe("daily records", () => {
  beforeEach(createMember);

  it("are one per date", async () => {
    await createRecord();
    await expect(createRecord()).rejects.toThrow();
    expect(await prisma.dailyRecord.count()).toBe(1);
  });

  it("have no absence portion on a WORK day, and always one on an absence", async () => {
    await expect(createRecord({ absencePortion: "HALF" })).rejects.toThrow(
      /daily_record_portion_check/,
    );
    await expect(
      createRecord({ recordType: "VACATION", startTime: null, expectedEndTime: null }),
    ).rejects.toThrow(/daily_record_portion_check/);
  });

  it("have no credit on a WORK day", async () => {
    await expect(createRecord({ creditedMinutes: 264 })).rejects.toThrow(
      /daily_record_work_credit_check/,
    );
  });

  it("have no negative minutes", async () => {
    await expect(createRecord({ workedMinutes: -1 })).rejects.toThrow(/daily_record_minutes_check/);
  });

  it("debit a leave balance with a field and an amount together, only on an absence", async () => {
    const absence = {
      recordType: "VACATION",
      absencePortion: "FULL",
      startTime: null,
      expectedEndTime: null,
      creditedMinutes: 528,
      workedMinutes: 0,
    } as const;
    await expect(createRecord({ ...absence, debitedLeaveField: "VACATION" })).rejects.toThrow(
      /daily_record_debit_check/,
    );
    await expect(createRecord({ ...absence, debitedLeaveDays: 1 })).rejects.toThrow(
      /daily_record_debit_check/,
    );
    await expect(
      createRecord({ ...absence, debitedLeaveField: "VACATION", debitedLeaveDays: 0 }),
    ).rejects.toThrow(/daily_record_debit_check/);
    await expect(
      createRecord({ debitedLeaveField: "VACATION", debitedLeaveDays: 1 }),
    ).rejects.toThrow(/daily_record_debit_check/);
    expect(
      await createRecord({ ...absence, debitedLeaveField: "VACATION", debitedLeaveDays: 1 }),
    ).toMatchObject({ debitedLeaveField: "VACATION", debitedLeaveDays: 1 });
  });

  it("keep a half day's hours next to its credit", async () => {
    expect(
      await createRecord({
        recordType: "HOLIDAY_EVE",
        absencePortion: "HALF",
        creditedMinutes: 264,
        endTime: new Date("2026-12-20T10:30:00Z"),
        workedMinutes: 270,
      }),
    ).toMatchObject({ creditedMinutes: 264, workedMinutes: 270 });
  });

  it("end after they start, and only once they have started", async () => {
    await expect(createRecord({ endTime: new Date("2026-12-20T05:00:00Z") })).rejects.toThrow(
      /daily_record_times_check/,
    );
    await expect(
      createRecord({ startTime: null, endTime: new Date("2026-12-20T10:00:00Z") }),
    ).rejects.toThrow(/daily_record_times_check/);
  });

  it("can be deleted, and take their periods with them", async () => {
    const day = await createRecord();
    await createPeriod(day.id, "2026-12-20T06:00:00Z", "2026-12-20T09:00:00Z");
    await prisma.dailyRecord.delete({ where: { id: day.id } });
    expect(await prisma.workPeriod.count()).toBe(0);
  });
});

describe("work periods", () => {
  beforeEach(createMember);

  it("end after they start", async () => {
    const day = await createRecord();
    await expect(
      createPeriod(day.id, "2026-12-20T09:00:00Z", "2026-12-20T08:59:00Z"),
    ).rejects.toThrow(/work_period_times_check/);
  });

  it("are at most one open per day", async () => {
    const day = await createRecord();
    await createPeriod(day.id, "2026-12-20T06:00:00Z");
    await expect(createPeriod(day.id, "2026-12-20T07:00:00Z")).rejects.toThrow();
    expect(await prisma.workPeriod.count()).toBe(1);
  });

  it("can be several closed ones and one open on a day, and one open on another day", async () => {
    const day = await createRecord();
    await createPeriod(day.id, "2026-12-20T06:00:00Z", "2026-12-20T09:00:00Z");
    await createPeriod(day.id, "2026-12-20T10:00:00Z", "2026-12-20T12:00:00Z");
    await createPeriod(day.id, "2026-12-20T13:00:00Z");
    const other = await createRecord({ workDate: new Date("2026-12-21") });
    await createPeriod(other.id, "2026-12-21T06:00:00Z");
    expect(await prisma.workPeriod.count()).toBe(4);
  });
});
