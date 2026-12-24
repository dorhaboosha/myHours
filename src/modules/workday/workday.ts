import "server-only";
import { Prisma, type DailyRecord } from "@/generated/prisma/client";
import { appConfig } from "@/config/app.config";
import { localDateToUtcMidnight, todayIn, workDateToLocalDate } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/modules/errors";
import { getSettingsOrThrow } from "@/modules/settings/settings";
import { canLogHours } from "./record-type";
import { requiredMinutesFor } from "./required-minutes";
import { calcExpectedEndTime, calcPeriodsWorkedMinutes } from "./time";
import type { TodayView } from "./today";

// Starting and stopping work today (spec 6), as the bot's WorkdayService: startWorkday,
// endWorkday and getTodayStatus. `now` is a parameter so the tests can set the clock.

const MAX_PERIODS = appConfig.limits.maxWorkPeriodsPerDay;

/** The client, or a transaction's. */
type Db = Prisma.TransactionClient;

/**
 * Runs a start or a stop in a transaction that holds the member's workday lock, and reads
 * the days only after taking it. Starts and stops of one member then run one after the
 * other: a double tap, a second device or a start just around midnight always sees what
 * the one before it wrote (the count of periods, the worked total, the open day). The
 * lock is released when the transaction ends.
 */
function withWorkdayLock<T>(memberKey: string, work: (tx: Db) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`workday:${memberKey}`}))`;
    return work(tx);
  });
}

/**
 * The open day: one with a start and no end. Usually a WORK day, but a half-day absence
 * can hold one too; a full-day absence has no start, so it never counts.
 */
function findOpenRecord(memberKey: string, db: Db = prisma) {
  return db.dailyRecord.findFirst({
    where: { memberKey, startTime: { not: null }, endTime: null },
    orderBy: { workDate: "desc" },
  });
}

function findRecordOn(memberKey: string, workDate: Date, db: Db = prisma) {
  return db.dailyRecord.findUnique({
    where: { memberKey_workDate: { memberKey, workDate } },
    include: { workPeriods: { orderBy: { startTime: "asc" } } },
  });
}

/** Throws PREVIOUS_RECORD_STILL_OPEN when the open day is not today. */
function assertNotEarlierDay(open: DailyRecord | null, today: string) {
  if (!open) return;
  const openDate = workDateToLocalDate(open.workDate);
  if (openDate !== today) {
    throw new AppError(
      "PREVIOUS_RECORD_STILL_OPEN",
      `A work period is still open on ${openDate}; close it before starting a new one.`,
      { openDate },
    );
  }
}

/**
 * Today for the "today" screen (spec 6.1). A period left open on an earlier date comes
 * first: nothing else is shown until that day is closed (spec 4).
 */
export async function getTodayView(memberKey: string, now: Date = new Date()): Promise<TodayView> {
  const settings = await getSettingsOrThrow(memberKey);
  const date = todayIn(settings.timeZone, now);
  const [open, record] = await Promise.all([
    findOpenRecord(memberKey),
    findRecordOn(memberKey, localDateToUtcMidnight(date)),
  ]);

  if (open) {
    const openDate = workDateToLocalDate(open.workDate);
    if (openDate !== date) {
      return { kind: "previousDayOpen", date, timeZone: settings.timeZone, openDate };
    }
  }

  return {
    kind: "day",
    date,
    timeZone: settings.timeZone,
    requiredMinutes: requiredMinutesFor(settings, date),
    record: record && {
      recordType: record.recordType,
      absencePortion: record.absencePortion,
      creditedMinutes: record.creditedMinutes,
      expectedEndTime: record.endTime === null ? record.expectedEndTime : null,
      periods: record.workPeriods.map(({ startTime, endTime }) => ({ startTime, endTime })),
    },
  };
}

/**
 * Starts a work period now (spec 6.2, the bot's /start).
 *
 * - Nothing recorded today: creates today's WORK day with period 1. The expected end is
 *   now plus today's required time.
 * - Today has closed periods, or is a half-day absence (½ vacation, ½ sick, a holiday
 *   eve whose other half is worked): opens another period on the same day. Its absence,
 *   credit and debit stay; the expected end covers only what is still missing.
 *
 * Refusals, in this order, as in the bot:
 * - PREVIOUS_RECORD_STILL_OPEN: a period is open on an earlier date (details.openDate).
 * - DAILY_RECORD_ALREADY_EXISTS: a period is already open today, also one that a start
 *   at the same moment (a double tap, a second device) opened first.
 * - DAY_MARKED_AS_ABSENCE: today is a full-day absence (details.recordType).
 * - WORK_PERIOD_LIMIT_REACHED: today already has 4 periods (details.max).
 * - USER_SETTINGS_NOT_FOUND: before the first-time setup.
 */
export async function startWorkday(memberKey: string, now: Date = new Date()): Promise<void> {
  const settings = await getSettingsOrThrow(memberKey);
  const today = todayIn(settings.timeZone, now);
  const workDate = localDateToUtcMidnight(today);
  const requiredMinutes = requiredMinutesFor(settings, today);

  await withWorkdayLock(memberKey, async (tx) => {
    const [open, existing] = await Promise.all([
      findOpenRecord(memberKey, tx),
      findRecordOn(memberKey, workDate, tx),
    ]);
    assertNotEarlierDay(open, today);
    if (open) {
      throw new AppError("DAILY_RECORD_ALREADY_EXISTS", "A work period is already open today.");
    }

    if (!existing) {
      const record = await tx.dailyRecord.create({
        data: {
          memberKey,
          workDate,
          recordType: "WORK",
          startTime: now,
          expectedEndTime: calcExpectedEndTime(now, requiredMinutes),
        },
      });
      await tx.workPeriod.create({ data: { dailyRecordId: record.id, startTime: now } });
      return;
    }

    if (!canLogHours(existing)) {
      throw new AppError("DAY_MARKED_AS_ABSENCE", "Today is marked as a full-day absence.", {
        recordType: existing.recordType,
      });
    }
    if (existing.workPeriods.length >= MAX_PERIODS) {
      throw new AppError("WORK_PERIOD_LIMIT_REACHED", `Today already has ${MAX_PERIODS} periods.`, {
        max: MAX_PERIODS,
      });
    }

    // Every earlier period is closed (an open one was refused above), so the day's worked
    // minutes are their total.
    const workedSoFar = existing.workedMinutes ?? 0;
    const stillMissing = Math.max(0, requiredMinutes - existing.creditedMinutes - workedSoFar);
    await tx.dailyRecord.update({
      where: { id: existing.id },
      data: {
        // The day keeps its first start; its end is cleared while the new period is open.
        startTime: existing.startTime ?? now,
        endTime: null,
        expectedEndTime: calcExpectedEndTime(now, stillMissing),
      },
    });
    await tx.workPeriod.create({ data: { dailyRecordId: existing.id, startTime: now } });
  }).catch(rethrowConcurrentStart);
}

/**
 * The lock already keeps two starts apart. Should anything write past it (a script, a
 * later feature), the unique indexes still refuse a second day for a date or a second
 * open period, and that refusal reads as "already started".
 */
function rethrowConcurrentStart(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new AppError("DAILY_RECORD_ALREADY_EXISTS", "A work period is already open today.");
  }
  throw error;
}

/**
 * Stops the open period now (spec 6.3, the bot's /end). The day's worked minutes become
 * the total of all its periods. There is no stopping at another time here: that is
 * editing the day (spec 8).
 *
 * Refusals, as in the bot:
 * - DAILY_RECORD_ALREADY_CLOSED: today's periods are all closed already
 *   (details.canStartAnotherPeriod: whether "start" would still work).
 * - ACTIVE_RECORD_NOT_FOUND: nothing open and nothing logged today.
 * - PREVIOUS_RECORD_STILL_OPEN: the open period is on an earlier date (details.openDate).
 * - USER_SETTINGS_NOT_FOUND: before the first-time setup.
 */
export async function endWorkday(memberKey: string, now: Date = new Date()): Promise<void> {
  const settings = await getSettingsOrThrow(memberKey);
  const today = todayIn(settings.timeZone, now);

  await withWorkdayLock(memberKey, async (tx) => {
    const [open, todayRecord] = await Promise.all([
      findOpenRecord(memberKey, tx),
      findRecordOn(memberKey, localDateToUtcMidnight(today), tx),
    ]);

    // A second stop at the same moment (a double tap, a second device) waits for the
    // first and lands here: refused, instead of moving the end.
    if (!open) {
      if (todayRecord) {
        throw new AppError("DAILY_RECORD_ALREADY_CLOSED", "Today's work is already stopped.", {
          canStartAnotherPeriod:
            canLogHours(todayRecord) && todayRecord.workPeriods.length < MAX_PERIODS,
        });
      }
      throw new AppError("ACTIVE_RECORD_NOT_FOUND", "No open work period to stop.");
    }
    assertNotEarlierDay(open, today);

    const periods = await tx.workPeriod.findMany({ where: { dailyRecordId: open.id } });
    const openPeriod = periods.find((period) => period.endTime === null);
    // An open day always has an open period (the bot checks it too).
    if (!openPeriod) {
      throw new AppError("ACTIVE_RECORD_NOT_FOUND", "The open day has no open period.");
    }
    const closed = periods.map((period) =>
      period.id === openPeriod.id ? { ...period, endTime: now } : period,
    );
    await tx.workPeriod.update({ where: { id: openPeriod.id }, data: { endTime: now } });
    await tx.dailyRecord.update({
      where: { id: open.id },
      data: { endTime: now, workedMinutes: calcPeriodsWorkedMinutes(closed, now) },
    });
  });
}
