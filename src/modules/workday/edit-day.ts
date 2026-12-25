import "server-only";
import type { WorkPeriod, WorkSettings } from "@/generated/prisma/client";
import type { AbsencePortion, DailyRecordType, LeaveBalanceField } from "@/generated/prisma/enums";
import { appConfig, type Weekday } from "@/config/app.config";
import {
  localDateToUtcMidnight,
  localTimeToUtc,
  parseLocalDate,
  todayIn,
  utcToLocalTime,
} from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/modules/errors";
import { applyPendingLeaveAccrual } from "@/modules/leave/balance";
import { HH_MM_RE } from "@/modules/settings/input";
import { getSettingsOrThrow } from "@/modules/settings/settings";
import {
  availableActions,
  isAllowed,
  resolveState,
  type EditAction,
  type EditRecordState,
} from "./edit-rules";
import { withWorkdayLock, type Db } from "./lock";
import { requiresPortionChoice, resolveAbsenceTerms, type AbsenceRecordType } from "./record-type";
import { requiredMinutesFor } from "./required-minutes";
import { calcExpectedEndTime, calcPeriodsWorkedMinutes, calcWorkedMinutes } from "./time";

// Viewing and editing one day (spec 7 and 8), as the bot's /record and /edit
// (EditWorkdayService): the same six states, the same changes and the same checks. Every
// change holds the member's workday lock, like start and stop, so it reads the day as the
// last change left it.

const MAX_PERIODS = appConfig.limits.maxWorkPeriodsPerDay;

/** The settings field of each leave balance. */
const BALANCE_FIELD = { VACATION: "vacationBalance", SICK: "sickBalance" } as const;

export type DayPeriod = { id: string; startTime: Date; endTime: Date | null };

/** One date, as the day card shows it. */
export type DayView = {
  date: string;
  timeZone: string;
  requiredMinutes: number;
  state: EditRecordState;
  record: {
    recordType: DailyRecordType;
    absencePortion: AbsencePortion | null;
    creditedMinutes: number;
    /** All periods, an open one counted up to the moment of reading. */
    workedMinutes: number;
    debitedLeaveField: LeaveBalanceField | null;
    debitedLeaveDays: number | null;
  } | null;
  periods: DayPeriod[];
  actions: EditAction[];
};

/** A leave balance a change moved: how much, and where it stands after. */
export type LeaveAdjustment = { field: LeaveBalanceField; days: number; balance: number };

/** What a change did beyond the day itself, for the message after saving (spec 8.1). */
export type EditResult = {
  refund: LeaveAdjustment | null;
  debit: LeaveAdjustment | null;
  /** Deleting a work day's last period removed the day. */
  dayDeleted: boolean;
};

const NOTHING_ELSE: EditResult = { refund: null, debit: null, dayDeleted: false };

function loadDay(db: Db, memberKey: string, workDate: Date) {
  return db.dailyRecord.findUnique({
    where: { memberKey_workDate: { memberKey, workDate } },
    include: { workPeriods: { orderBy: { startTime: "asc" } } },
  });
}

type LoadedDay = NonNullable<Awaited<ReturnType<typeof loadDay>>>;

/** A date with its record (or none) and its state; CONFLICT unless the state allows `action`. */
async function dayFor(tx: Db, memberKey: string, date: string, action: EditAction) {
  const record = await loadDay(tx, memberKey, localDateToUtcMidnight(date));
  const state = resolveState(record);
  if (!isAllowed(state, action)) {
    throw new AppError("CONFLICT", `${action} is not allowed on ${date} (${state}).`);
  }
  return { record, state };
}

/** The day as the day card shows it (spec 7, the bot's /record). */
export async function getDayView(
  memberKey: string,
  date: string,
  now: Date = new Date(),
): Promise<DayView> {
  parseLocalDate(date);
  return dayViewOf(await getSettingsOrThrow(memberKey), memberKey, date, now);
}

async function dayViewOf(
  settings: WorkSettings,
  memberKey: string,
  date: string,
  now: Date,
): Promise<DayView> {
  const record = await loadDay(prisma, memberKey, localDateToUtcMidnight(date));
  const state = resolveState(record);
  const periods = (record?.workPeriods ?? []).map(({ id, startTime, endTime }) => ({
    id,
    startTime,
    endTime,
  }));
  return {
    date,
    timeZone: settings.timeZone,
    requiredMinutes: requiredMinutesFor(settings, date),
    state,
    record: record && {
      recordType: record.recordType,
      absencePortion: record.absencePortion,
      creditedMinutes: record.creditedMinutes,
      workedMinutes: calcPeriodsWorkedMinutes(periods, now),
      debitedLeaveField: record.debitedLeaveField,
      debitedLeaveDays: record.debitedLeaveDays,
    },
    periods,
    actions: availableActions(state, periods.length),
  };
}

/** The days screen: a month on the calendar and one date of it on the day card. */
export type DaysScreen = {
  /** Today in the settings' time zone. */
  today: string;
  /** "YYYY-MM" */
  month: string;
  marks: MonthMark[];
  workdays: Weekday[];
  day: DayView;
};

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function validDate(date: string | undefined): string | null {
  if (date === undefined) return null;
  try {
    return parseLocalDate(date).toString();
  } catch {
    return null;
  }
}

/**
 * The days screen for the address's `month` ("YYYY-MM") and `date` ("YYYY-MM-DD"), each
 * ignored unless valid. The date chosen is `date`; without one, today when the month is
 * today's, otherwise the month's first day. The month follows the date when there is no
 * month.
 */
export async function getDaysScreen(
  memberKey: string,
  query: { month?: string; date?: string },
  now: Date = new Date(),
): Promise<DaysScreen> {
  const settings = await getSettingsOrThrow(memberKey);
  const today = todayIn(settings.timeZone, now);
  const date = validDate(query.date);
  const month =
    query.month !== undefined && MONTH_RE.test(query.month)
      ? query.month
      : (date ?? today).slice(0, 7);
  const chosen =
    date !== null && date.startsWith(month)
      ? date
      : today.startsWith(month)
        ? today
        : `${month}-01`;
  const [marks, day] = await Promise.all([
    getMonthMarks(memberKey, month),
    dayViewOf(settings, memberKey, chosen, now),
  ]);
  return { today, month, marks, workdays: settings.workdays as Weekday[], day };
}

/** A day of a month on the calendar: worked (a dot) or an absence (a ring). */
export type MonthMark = { date: string; kind: "work" | "absence" };

/** The recorded days of a month ("YYYY-MM"), for the calendar. */
export async function getMonthMarks(memberKey: string, month: string): Promise<MonthMark[]> {
  const first = parseLocalDate(`${month}-01`);
  const records = await prisma.dailyRecord.findMany({
    where: {
      memberKey,
      workDate: {
        gte: localDateToUtcMidnight(first.toString()),
        lt: localDateToUtcMidnight(first.add({ months: 1 }).toString()),
      },
    },
    select: { workDate: true, recordType: true },
    orderBy: { workDate: "asc" },
  });
  return records.map(({ workDate, recordType }) => ({
    date: workDate.toISOString().slice(0, 10),
    kind: recordType === "WORK" ? "work" : "absence",
  }));
}

/** Throws INVALID_TIME_FORMAT unless the time is a strict HH:mm. */
function assertTime(time: string) {
  if (!HH_MM_RE.test(time)) {
    throw new AppError("INVALID_TIME_FORMAT", `"${time}" is not an HH:mm time.`);
  }
}

/** The moments of HH:mm times on the date; INVALID_TIME_RANGE unless the end is later. */
function toRange(date: string, start: string, end: string, timeZone: string) {
  const startTime = localTimeToUtc(date, start, timeZone);
  const endTime = localTimeToUtc(date, end, timeZone);
  if (endTime.getTime() <= startTime.getTime()) {
    throw new AppError("INVALID_TIME_RANGE", "The end time must be after the start time.");
  }
  return { startTime, endTime };
}

/**
 * INVALID_TIME_RANGE when [start, end) overlaps another period of the day (not the one
 * being edited). Back to back (one ends at 15:00, the next starts at 15:00) is fine.
 */
function assertNoOverlap(
  periods: WorkPeriod[],
  startTime: Date,
  endTime: Date,
  timeZone: string,
  ignoreId?: string,
) {
  const index = periods.findIndex(
    (p) =>
      p.id !== ignoreId &&
      startTime.getTime() < (p.endTime?.getTime() ?? Infinity) &&
      p.startTime.getTime() < endTime.getTime(),
  );
  if (index === -1) return;
  const clash = periods[index];
  const range = `${utcToLocalTime(clash.startTime, timeZone)}–${
    clash.endTime ? utcToLocalTime(clash.endTime, timeZone) : ""
  }`;
  throw new AppError("INVALID_TIME_RANGE", `That overlaps work period ${index + 1} (${range}).`, {
    overlapsPeriod: index + 1,
    overlapsRange: range,
  });
}

/** The expected end of a day that starts then: the required time the credit does not cover. */
function sessionExpectedEnd(startTime: Date, requiredMinutes: number, creditedMinutes: number) {
  return calcExpectedEndTime(startTime, Math.max(0, requiredMinutes - creditedMinutes));
}

type Times = { startTime: Date; endTime: Date | null };

/** The day's fields that mirror its closed periods (sorted, at least one). */
function fieldsFromClosedPeriods(periods: Times[], requiredMinutes: number, credited: number) {
  const startTime = periods[0].startTime;
  return {
    startTime,
    endTime: periods[periods.length - 1].endTime,
    workedMinutes: calcPeriodsWorkedMinutes(periods),
    expectedEndTime: sessionExpectedEnd(startTime, requiredMinutes, credited),
  };
}

function sortByStart<P extends Times>(periods: P[]): P[] {
  return [...periods].sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
}

/** The period with this id on the day; CONFLICT when it is gone (changed elsewhere). */
function periodOf(record: LoadedDay | null, periodId: string): WorkPeriod {
  const period = record?.workPeriods.find((p) => p.id === periodId);
  if (!period) throw new AppError("CONFLICT", "That work period is no longer on this day.");
  return period;
}

/** Moves a leave balance by `days` (negative debits) and says where it stands after. */
async function moveBalance(
  tx: Db,
  memberKey: string,
  field: LeaveBalanceField,
  days: number,
): Promise<number> {
  const name = BALANCE_FIELD[field];
  const settings = await tx.workSettings.update({
    where: { memberKey },
    data: { [name]: { increment: days } },
  });
  return settings[name];
}

/** Gives back what the day debited before, if anything. */
async function refundPrevious(
  tx: Db,
  memberKey: string,
  record: LoadedDay | null,
): Promise<LeaveAdjustment | null> {
  const field = record?.debitedLeaveField ?? null;
  const days = record?.debitedLeaveDays ?? null;
  if (field === null || days === null || days <= 0) return null;
  return { field, days, balance: await moveBalance(tx, memberKey, field, days) };
}

/**
 * Closes the open period of an open day at an HH:mm on that date (the bot's SET_END_HOUR).
 * Earlier periods and any absence stay; the day's worked minutes become their total.
 */
export async function setEndHour(
  memberKey: string,
  date: string,
  end: string,
): Promise<EditResult> {
  assertTime(end);
  parseLocalDate(date);
  const settings = await getSettingsOrThrow(memberKey);

  return withWorkdayLock(memberKey, async (tx) => {
    const { record } = await dayFor(tx, memberKey, date, "SET_END_HOUR");
    const open = record!.workPeriods.find((p) => p.endTime === null);
    if (!open) throw new AppError("CONFLICT", "The open day has no open period.");

    const endTime = localTimeToUtc(date, end, settings.timeZone);
    if (endTime.getTime() <= open.startTime.getTime()) {
      throw new AppError("INVALID_TIME_RANGE", "The end time must be after the start time.");
    }
    const periods = record!.workPeriods.map((p) => (p.id === open.id ? { ...p, endTime } : p));
    await tx.workPeriod.update({ where: { id: open.id }, data: { endTime } });
    await tx.dailyRecord.update({
      where: { id: record!.id },
      data: { endTime, workedMinutes: calcPeriodsWorkedMinutes(periods) },
    });
    return NOTHING_ELSE;
  });
}

/**
 * Makes the date a closed WORK day of one period, start to end (the bot's
 * SET_START_AND_END_HOURS; CONVERT_TO_WORK on a half day). Any periods it had are
 * replaced, its credit cleared, and what it debited given back.
 */
export async function setStartAndEndHours(
  memberKey: string,
  date: string,
  start: string,
  end: string,
  action: "SET_START_AND_END_HOURS" | "CONVERT_TO_WORK" = "SET_START_AND_END_HOURS",
): Promise<EditResult> {
  assertTime(start);
  assertTime(end);
  parseLocalDate(date);
  // Catch the accrual up first, as the bot does: a refund lands on today's balance.
  const settings = await applyPendingLeaveAccrual(memberKey);
  const requiredMinutes = requiredMinutesFor(settings, date);
  const { startTime, endTime } = toRange(date, start, end, settings.timeZone);
  const workDate = localDateToUtcMidnight(date);

  return withWorkdayLock(memberKey, async (tx) => {
    const { record: existing } = await dayFor(tx, memberKey, date, action);
    const data = {
      recordType: "WORK" as const,
      absencePortion: null,
      startTime,
      expectedEndTime: calcExpectedEndTime(startTime, requiredMinutes),
      endTime,
      workedMinutes: calcWorkedMinutes(startTime, endTime),
      // A WORK day never carries a credit or a debit.
      creditedMinutes: 0,
      debitedLeaveField: null,
      debitedLeaveDays: null,
    };
    const record = await tx.dailyRecord.upsert({
      where: { memberKey_workDate: { memberKey, workDate } },
      update: data,
      create: { memberKey, workDate, ...data },
    });
    await tx.workPeriod.deleteMany({ where: { dailyRecordId: record.id } });
    await tx.workPeriod.create({ data: { dailyRecordId: record.id, startTime, endTime } });
    const refund = await refundPrevious(tx, memberKey, existing);
    return { ...NOTHING_ELSE, refund };
  });
}

/**
 * Logs the hours worked on a half day as one period, replacing any it had (the bot's
 * LOG_HOURS). The absence, its credit and its debit stay.
 */
export async function logHours(
  memberKey: string,
  date: string,
  start: string,
  end: string,
): Promise<EditResult> {
  assertTime(start);
  assertTime(end);
  parseLocalDate(date);
  const settings = await getSettingsOrThrow(memberKey);
  const requiredMinutes = requiredMinutesFor(settings, date);
  const { startTime, endTime } = toRange(date, start, end, settings.timeZone);

  return withWorkdayLock(memberKey, async (tx) => {
    const { record } = await dayFor(tx, memberKey, date, "LOG_HOURS");
    await tx.dailyRecord.update({
      where: { id: record!.id },
      data: {
        startTime,
        expectedEndTime: sessionExpectedEnd(startTime, requiredMinutes, record!.creditedMinutes),
        endTime,
        workedMinutes: calcWorkedMinutes(startTime, endTime),
      },
    });
    await tx.workPeriod.deleteMany({ where: { dailyRecordId: record!.id } });
    await tx.workPeriod.create({ data: { dailyRecordId: record!.id, startTime, endTime } });
    return NOTHING_ELSE;
  });
}

/**
 * Adds a closed period to a day that has hours and no open period (the bot's
 * ADD_WORK_PERIOD). The day's first start, last end and total follow its periods.
 */
export async function addWorkPeriod(
  memberKey: string,
  date: string,
  start: string,
  end: string,
): Promise<EditResult> {
  assertTime(start);
  assertTime(end);
  parseLocalDate(date);
  const settings = await getSettingsOrThrow(memberKey);
  const requiredMinutes = requiredMinutesFor(settings, date);
  const { startTime, endTime } = toRange(date, start, end, settings.timeZone);

  return withWorkdayLock(memberKey, async (tx) => {
    const { record } = await dayFor(tx, memberKey, date, "ADD_WORK_PERIOD");
    const periods = record!.workPeriods;
    if (periods.length === 0) throw new AppError("CONFLICT", `${date} has no periods yet.`);
    if (periods.length >= MAX_PERIODS) {
      throw new AppError("WORK_PERIOD_LIMIT_REACHED", `${date} already has ${MAX_PERIODS}.`, {
        max: MAX_PERIODS,
      });
    }
    assertNoOverlap(periods, startTime, endTime, settings.timeZone);

    const added = await tx.workPeriod.create({
      data: { dailyRecordId: record!.id, startTime, endTime },
    });
    await tx.dailyRecord.update({
      where: { id: record!.id },
      data: fieldsFromClosedPeriods(
        sortByStart([...periods, added]),
        requiredMinutes,
        record!.creditedMinutes,
      ),
    });
    return NOTHING_ELSE;
  });
}

/** Changes one period's times (the bot's EDIT_WORK_PERIOD); no overlap with the others. */
export async function editWorkPeriod(
  memberKey: string,
  date: string,
  periodId: string,
  start: string,
  end: string,
): Promise<EditResult> {
  assertTime(start);
  assertTime(end);
  parseLocalDate(date);
  const settings = await getSettingsOrThrow(memberKey);
  const requiredMinutes = requiredMinutesFor(settings, date);
  const { startTime, endTime } = toRange(date, start, end, settings.timeZone);

  return withWorkdayLock(memberKey, async (tx) => {
    const { record } = await dayFor(tx, memberKey, date, "EDIT_WORK_PERIOD");
    const target = periodOf(record, periodId);
    assertNoOverlap(record!.workPeriods, startTime, endTime, settings.timeZone, target.id);

    const periods = sortByStart(
      record!.workPeriods.map((p) => (p.id === target.id ? { ...p, startTime, endTime } : p)),
    );
    await tx.workPeriod.update({ where: { id: target.id }, data: { startTime, endTime } });
    await tx.dailyRecord.update({
      where: { id: record!.id },
      data: fieldsFromClosedPeriods(periods, requiredMinutes, record!.creditedMinutes),
    });
    return NOTHING_ELSE;
  });
}

/**
 * Deletes one period (the bot's DELETE_WORK_PERIOD). The last period of a work day takes
 * the day with it; the last one of a half day leaves the absence without hours.
 */
export async function deleteWorkPeriod(
  memberKey: string,
  date: string,
  periodId: string,
): Promise<EditResult> {
  parseLocalDate(date);
  const settings = await getSettingsOrThrow(memberKey);
  const requiredMinutes = requiredMinutesFor(settings, date);

  return withWorkdayLock(memberKey, async (tx) => {
    const { record } = await dayFor(tx, memberKey, date, "DELETE_WORK_PERIOD");
    const target = periodOf(record, periodId);
    const remaining = record!.workPeriods.filter((p) => p.id !== target.id);

    if (remaining.length === 0 && record!.recordType === "WORK") {
      // A work day never carries a debit, so there is nothing to give back.
      await tx.dailyRecord.delete({ where: { id: record!.id } });
      return { ...NOTHING_ELSE, dayDeleted: true };
    }
    await tx.workPeriod.delete({ where: { id: target.id } });
    await tx.dailyRecord.update({
      where: { id: record!.id },
      data:
        remaining.length > 0
          ? fieldsFromClosedPeriods(remaining, requiredMinutes, record!.creditedMinutes)
          : // A half day without hours, as marking it leaves it.
            { startTime: null, expectedEndTime: null, endTime: null, workedMinutes: 0 },
    });
    return NOTHING_ELSE;
  });
}

/**
 * Marks the date as an absence (the bot's MARK_ABSENCE), with the credit and debit of
 * resolveAbsenceTerms (spec 8.2). A half day keeps the hours the date had; a full day
 * clears them with their periods. What the date debited before is given back in the same
 * transaction, so a day never holds two debits. Balances may go below 0.
 *
 * `portion` is required for VACATION and SICK (VALIDATION_ERROR otherwise, before any
 * write); a holiday eve without one is HALF (the company's half only).
 */
export async function markAbsence(
  memberKey: string,
  date: string,
  type: AbsenceRecordType,
  portion?: AbsencePortion,
): Promise<EditResult> {
  if (portion === undefined && requiresPortionChoice(type)) {
    throw new AppError("VALIDATION_ERROR", `A portion (FULL or HALF) is required for ${type}.`);
  }
  parseLocalDate(date);
  // Catch the accrual up before debiting, as the bot does (spec 9).
  const settings = await applyPendingLeaveAccrual(memberKey);
  const requiredMinutes = requiredMinutesFor(settings, date);
  const terms = resolveAbsenceTerms(
    type,
    portion ?? (type === "HOLIDAY_EVE" ? "HALF" : "FULL"),
    requiredMinutes,
  );
  const workDate = localDateToUtcMidnight(date);

  return withWorkdayLock(memberKey, async (tx) => {
    const { record: existing } = await dayFor(tx, memberKey, date, "MARK_ABSENCE");
    const keptStart = terms.allowsWorkHours ? (existing?.startTime ?? null) : null;
    const keepHours = keptStart !== null;
    const data = {
      recordType: type,
      absencePortion: terms.portion,
      startTime: keptStart,
      expectedEndTime: keepHours
        ? sessionExpectedEnd(keptStart, requiredMinutes, terms.creditedMinutes)
        : null,
      endTime: keepHours ? existing!.endTime : null,
      // Null while a kept period is still open, like any open day.
      workedMinutes: keepHours ? existing!.workedMinutes : 0,
      creditedMinutes: terms.creditedMinutes,
      debitedLeaveField: terms.debitField,
      debitedLeaveDays: terms.debitDays,
    };
    const record = await tx.dailyRecord.upsert({
      where: { memberKey_workDate: { memberKey, workDate } },
      update: data,
      create: { memberKey, workDate, ...data },
    });
    if (!keepHours) await tx.workPeriod.deleteMany({ where: { dailyRecordId: record.id } });

    const refund = await refundPrevious(tx, memberKey, existing);
    const debit =
      terms.debitField !== null && terms.debitDays !== null
        ? {
            field: terms.debitField,
            days: terms.debitDays,
            balance: await moveBalance(tx, memberKey, terms.debitField, -terms.debitDays),
          }
        : null;
    // When both moved the same balance, the refund's "after" is before the debit: report
    // the final value for both.
    if (refund && debit && refund.field === debit.field) refund.balance = debit.balance;
    return { refund, debit, dayDeleted: false };
  });
}
