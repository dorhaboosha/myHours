import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { isAppError } from "@/modules/errors";
import { applyPendingLeaveAccrual } from "@/modules/leave/balance";
import { createSettings, getSettings, updateSetting } from "@/modules/settings/settings";
import { createMember, createSettings as insertSettings, resetDatabase } from "./helpers";

const SETUP = {
  dailyRequiredMinutes: 528,
  workdays: [0, 1, 2, 3, 4] as (0 | 1 | 2 | 3 | 4)[],
  timeZone: "Asia/Jerusalem",
  vacationAccrualRate: 1,
  sickAccrualRate: 1.5,
};

/** The error a promise was rejected with. */
async function rejection(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected a rejection");
}

beforeEach(async () => {
  await resetDatabase();
  await createMember();
});

afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

describe("createSettings (the first-time setup)", () => {
  it("saves the values, with zero balances and no Chol HaMoed hours", async () => {
    await createSettings("dor", SETUP, new Date("2026-12-24T10:00:00Z"));
    const settings = await getSettings("dor");
    expect(settings).toMatchObject({
      ...SETUP,
      cholHamoedRequiredMinutes: null,
      vacationBalance: 0,
      sickBalance: 0,
    });
  });

  it("starts the accrual now, with this month counted as applied (as the bot's /setup)", async () => {
    const now = new Date("2026-12-24T10:00:00Z");
    const settings = await createSettings("dor", SETUP, now);
    expect(settings.accrualAnchorAt).toEqual(now);
    // Midnight on December 1st in Israel.
    expect(settings.accrualAppliedThrough).toEqual(new Date("2026-11-30T22:00:00Z"));
  });

  it("refuses a second setup, and leaves the first one as it was", async () => {
    await createSettings("dor", SETUP);
    const error = await rejection(createSettings("dor", { ...SETUP, dailyRequiredMinutes: 60 }));
    expect(isAppError(error, "SETUP_ALREADY_COMPLETED")).toBe(true);
    expect((await getSettings("dor"))?.dailyRequiredMinutes).toBe(528);
  });

  it("refuses the loser of two setups at the same moment", async () => {
    const results = await Promise.allSettled([
      createSettings("dor", SETUP),
      createSettings("dor", { ...SETUP, dailyRequiredMinutes: 60 }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect(isAppError(rejected?.reason, "SETUP_ALREADY_COMPLETED")).toBe(true);
  });
});

describe("updateSetting", () => {
  it("changes only the field given", async () => {
    await createSettings("dor", SETUP);
    await updateSetting("dor", { field: "workdays", value: [1, 2, 3, 4, 5] });
    await updateSetting("dor", { field: "cholHamoedRequiredMinutes", value: 360 });
    expect(await getSettings("dor")).toMatchObject({
      ...SETUP,
      workdays: [1, 2, 3, 4, 5],
      cholHamoedRequiredMinutes: 360,
    });
    await updateSetting("dor", { field: "cholHamoedRequiredMinutes", value: null });
    expect((await getSettings("dor"))?.cholHamoedRequiredMinutes).toBeNull();
  });

  it("overwrites a balance and leaves the accrual bookkeeping alone (spec 9)", async () => {
    const before = await createSettings("dor", SETUP);
    await updateSetting("dor", { field: "vacationBalance", value: -2.5 });
    const after = await getSettings("dor");
    expect(after?.vacationBalance).toBe(-2.5);
    expect(after?.accrualAnchorAt).toEqual(before.accrualAnchorAt);
    expect(after?.accrualAppliedThrough).toEqual(before.accrualAppliedThrough);
  });

  it("throws USER_SETTINGS_NOT_FOUND before the setup", async () => {
    const error = await rejection(updateSetting("dor", { field: "timeZone", value: "Asia/Tokyo" }));
    expect(isAppError(error, "USER_SETTINGS_NOT_FOUND")).toBe(true);
  });
});

describe("applyPendingLeaveAccrual", () => {
  it("adds the months owed since the last catch-up, once", async () => {
    await createSettings("dor", SETUP, new Date("2026-10-15T10:00:00Z"));
    const now = new Date("2026-12-24T10:00:00Z");
    // November and December.
    const settings = await applyPendingLeaveAccrual("dor", now);
    expect([settings.vacationBalance, settings.sickBalance]).toEqual([2, 3]);
    const again = await applyPendingLeaveAccrual("dor", now);
    expect([again.vacationBalance, again.sickBalance]).toEqual([2, 3]);
  });

  it("writes nothing when nothing is owed", async () => {
    const created = await createSettings("dor", SETUP, new Date("2026-12-01T10:00:00Z"));
    const settings = await applyPendingLeaveAccrual("dor", new Date("2026-12-24T10:00:00Z"));
    expect(settings.updatedAt).toEqual(created.updatedAt);
  });

  it("counts from createdAt the first time, for settings brought over without an anchor", async () => {
    await insertSettings({ createdAt: new Date("2026-09-10T10:00:00Z"), vacationBalance: 4 });
    const settings = await applyPendingLeaveAccrual("dor", new Date("2026-12-24T10:00:00Z"));
    // October, November and December.
    expect([settings.vacationBalance, settings.sickBalance]).toEqual([7, 4.5]);
    expect(settings.accrualAnchorAt).toEqual(new Date("2026-09-10T10:00:00Z"));
  });

  it("adds each month once when several requests catch up together", async () => {
    await createSettings("dor", SETUP, new Date("2026-10-15T10:00:00Z"));
    const now = new Date("2026-12-24T10:00:00Z");
    await Promise.all(Array.from({ length: 5 }, () => applyPendingLeaveAccrual("dor", now)));
    const settings = await getSettings("dor");
    expect([settings?.vacationBalance, settings?.sickBalance]).toEqual([2, 3]);
  });

  it("keeps the monthly days coming on top of a balance typed over (spec 9)", async () => {
    await createSettings("dor", SETUP, new Date("2026-10-15T10:00:00Z"));
    await updateSetting("dor", { field: "vacationBalance", value: 10 });
    const settings = await applyPendingLeaveAccrual("dor", new Date("2026-12-24T10:00:00Z"));
    expect(settings.vacationBalance).toBe(12);
  });

  it("throws USER_SETTINGS_NOT_FOUND before the setup", async () => {
    const error = await rejection(applyPendingLeaveAccrual("dor"));
    expect(isAppError(error, "USER_SETTINGS_NOT_FOUND")).toBe(true);
  });
});
