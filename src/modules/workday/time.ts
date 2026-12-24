// The time arithmetic of a workday, as in the bot's TimeCalculationService.

import { addMinutes, minutesBetween } from "@/lib/dates";

type Period = { startTime: Date; endTime: Date | null };

/** When the day's required time is reached: the first start plus the required minutes. */
export function calcExpectedEndTime(startTime: Date, requiredMinutes: number): Date {
  return addMinutes(startTime, requiredMinutes);
}

/** Whole minutes worked from start to end, never negative. */
export function calcWorkedMinutes(startTime: Date, endTime: Date): number {
  return minutesBetween(startTime, endTime);
}

/**
 * The minutes worked across a day's periods: a closed one from start to end, an open one
 * from start to now. Each period is floored to whole minutes on its own, as in the bot.
 */
export function calcPeriodsWorkedMinutes(
  periods: readonly Period[],
  now: Date = new Date(),
): number {
  return periods.reduce((total, p) => total + minutesBetween(p.startTime, p.endTime ?? now), 0);
}

/** Worked minus required: positive is overtime, negative is missing time. */
export function calcBalance(workedMinutes: number, requiredMinutes: number): number {
  return workedMinutes - requiredMinutes;
}

/** Minutes left until the required time, never below 0. */
export function calcRemainingMinutes(workedSoFar: number, requiredMinutes: number): number {
  return Math.max(0, requiredMinutes - workedSoFar);
}

/** One period as the day view shows it: an open one counted up to now. */
export type WorkPeriodView = {
  startTime: Date;
  endTime: Date | null;
  workedMinutes: number;
};

/** A day's periods with the minutes of each. */
export function toWorkPeriodViews(
  periods: readonly Period[],
  now: Date = new Date(),
): WorkPeriodView[] {
  return periods.map((p) => ({
    startTime: p.startTime,
    endTime: p.endTime,
    workedMinutes: minutesBetween(p.startTime, p.endTime ?? now),
  }));
}
