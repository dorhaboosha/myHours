import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { assertTestDatabase } from "./test-database";

/**
 * Empties every table. TRUNCATE skips the no-delete trigger. Checks first that the
 * client is connected to the test database, whatever the environment says.
 */
export async function resetDatabase() {
  const [{ db }] = await prisma.$queryRaw<{ db: string }[]>`select current_database() as db`;
  assertTestDatabase(db);
  await prisma.$executeRawUnsafe(
    `TRUNCATE "work_period", "daily_record", "work_settings", "member" CASCADE`,
  );
}

/** The member, as the seed creates it. */
export function createMember() {
  return prisma.member.create({ data: { key: "dor" } });
}

/**
 * Settings like the bot's defaults (8:48 a day, Sunday to Thursday). Overrides are
 * written as given, so a test can write what the app never would.
 */
export function createSettings(overrides: Partial<Prisma.WorkSettingsUncheckedCreateInput> = {}) {
  return prisma.workSettings.create({
    data: {
      memberKey: "dor",
      dailyRequiredMinutes: 528,
      timeZone: "Asia/Jerusalem",
      workdays: [0, 1, 2, 3, 4],
      vacationAccrualRate: 1,
      sickAccrualRate: 1.5,
      ...overrides,
    },
  });
}

/** A day; by default an open WORK day on 2026-12-20 that started at 08:00 Israel time. */
export function createRecord(overrides: Partial<Prisma.DailyRecordUncheckedCreateInput> = {}) {
  return prisma.dailyRecord.create({
    data: {
      memberKey: "dor",
      workDate: new Date("2026-12-20"),
      recordType: "WORK",
      startTime: new Date("2026-12-20T06:00:00Z"),
      expectedEndTime: new Date("2026-12-20T14:48:00Z"),
      ...overrides,
    },
  });
}

/** A work period on a day; open unless an end is given. */
export function createPeriod(dailyRecordId: string, startTime: string, endTime?: string) {
  return prisma.workPeriod.create({
    data: {
      dailyRecordId,
      startTime: new Date(startTime),
      endTime: endTime === undefined ? null : new Date(endTime),
    },
  });
}
