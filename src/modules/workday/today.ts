// The numbers of the "today" screen (spec 6.1, the bot's /status), from what the server
// read. Pure and free of Temporal: the browser runs it again every minute, so the time
// worked counts up without asking the server.

import { appConfig } from "@/config/app.config";
import { addMinutes } from "@/lib/clock";
import type { AbsencePortion, DailyRecordType } from "@/generated/prisma/enums";
import { canLogHours } from "./record-type";
import { calcBalance, calcPeriodsWorkedMinutes, calcRemainingMinutes } from "./time";

export type TodayPeriod = { startTime: Date; endTime: Date | null };

/** Today's record, as far as the screen needs it. */
export type TodayRecord = {
  recordType: DailyRecordType;
  absencePortion: AbsencePortion | null;
  creditedMinutes: number;
  /** Set while a period is open: when the day's required time is reached. */
  expectedEndTime: Date | null;
  /** In start order. */
  periods: TodayPeriod[];
};

/** Today, as the server read it. */
export type TodayDay = {
  /** Today in the settings' time zone, "YYYY-MM-DD". */
  date: string;
  timeZone: string;
  requiredMinutes: number;
  /** Null when nothing is recorded today yet. */
  record: TodayRecord | null;
};

/**
 * What the screen shows: today, or only a message when a period is still open on an
 * earlier date (spec 4), which has to be closed first.
 */
export type TodayView =
  | { kind: "previousDayOpen"; date: string; timeZone: string; openDate: string }
  | ({ kind: "day" } & TodayDay);

/**
 * - notStarted: nothing logged today yet (maybe a half-day absence): "start".
 * - working: a period is open: "stop".
 * - finished: every period is closed: "start another period", while there is room.
 * - fullDayAbsence: no hours can be logged today.
 */
export type TodayState = "notStarted" | "working" | "finished" | "fullDayAbsence";

export type TodayStatus = {
  state: TodayState;
  /** All of today's periods, the open one up to now. */
  workedMinutes: number;
  creditedMinutes: number;
  requiredMinutes: number;
  /** Worked plus credited: what counts toward the required time. */
  countedMinutes: number;
  /** Until the required time, never below 0. */
  remainingMinutes: number;
  /** Counted minus required: positive is overtime. */
  balanceMinutes: number;
  /**
   * Working: the expected end saved when the period started (the bot's /status).
   * Otherwise: when the day would be complete if a period started now, as "start"
   * would save it (now plus what is still missing).
   */
  expectedEndTime: Date;
  /** While working: the required time is reached ("you reached your daily goal"). */
  goalReached: boolean;
  /** Periods that can still be opened today. */
  periodsLeft: number;
  /** Whether "start" is offered. */
  canStart: boolean;
};

/** Today's numbers at a moment. */
export function todayStatus(
  day: TodayDay,
  now: Date,
  maxPeriods: number = appConfig.limits.maxWorkPeriodsPerDay,
): TodayStatus {
  const record = day.record;
  const periods = record?.periods ?? [];
  const creditedMinutes = record?.creditedMinutes ?? 0;
  const workedMinutes = calcPeriodsWorkedMinutes(periods, now);
  const countedMinutes = workedMinutes + creditedMinutes;
  const remainingMinutes = calcRemainingMinutes(countedMinutes, day.requiredMinutes);
  const open = periods.some((period) => period.endTime === null);

  let state: TodayState;
  if (record && !canLogHours(record)) state = "fullDayAbsence";
  else if (open) state = "working";
  else if (periods.length > 0) state = "finished";
  else state = "notStarted";

  const periodsLeft = Math.max(0, maxPeriods - periods.length);
  const expectedEndTime =
    state === "working" && record?.expectedEndTime
      ? record.expectedEndTime
      : addMinutes(now, remainingMinutes);

  return {
    state,
    workedMinutes,
    creditedMinutes,
    requiredMinutes: day.requiredMinutes,
    countedMinutes,
    remainingMinutes,
    balanceMinutes: calcBalance(countedMinutes, day.requiredMinutes),
    expectedEndTime,
    goalReached: state === "working" && remainingMinutes === 0,
    periodsLeft,
    canStart: state === "notStarted" || (state === "finished" && periodsLeft > 0),
  };
}
