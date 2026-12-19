// The week and month a summary covers, as in the bot's dateRangeUtils. Dates are
// "YYYY-MM-DD" in the user's time zone.

import { Temporal } from "temporal-polyfill";
import type { Weekday } from "@/config/app.config";
import { parseLocalDate, todayIn, weekdayOf } from "@/lib/dates";

export type WeekWindow = {
  /** Sunday of the calendar week (may not be a workday). */
  calendarStart: string;
  /** Saturday of the calendar week (may not be a workday). */
  calendarEnd: string;
  /** The week's first workday: the summary's start date. */
  startDate: string;
  /** The week's last workday: the summary's end date. */
  endDate: string;
  /** Every workday of the week, in order. */
  workdayDates: string[];
};

export type MonthWindow = {
  /** "YYYY-MM". */
  month: string;
  /** The first day of the month. */
  startDate: string;
  /** The last day of the month. */
  endDate: string;
  /** Every workday of the month, in order. */
  workdayDates: string[];
};

/**
 * The Sunday-to-Saturday week that holds the reference date (today in the time zone
 * when omitted), and its workdays.
 */
export function getWeekWindow(
  workdays: readonly Weekday[],
  timeZone: string,
  referenceDate?: string,
): WeekWindow {
  const reference = parseLocalDate(referenceDate ?? todayIn(timeZone));
  const sunday = reference.subtract({ days: weekdayOf(reference) });
  const saturday = sunday.add({ days: 6 });

  const workdayDates = daysFrom(sunday, 7)
    .filter((day) => workdays.includes(weekdayOf(day)))
    .map(String);

  return {
    calendarStart: sunday.toString(),
    calendarEnd: saturday.toString(),
    startDate: workdayDates[0] ?? sunday.toString(),
    endDate: workdayDates.at(-1) ?? saturday.toString(),
    workdayDates,
  };
}

/** The calendar month "YYYY-MM" (this month in the time zone when omitted), and its workdays. */
export function getMonthWindow(
  workdays: readonly Weekday[],
  timeZone: string,
  referenceMonth?: string,
): MonthWindow {
  const first = referenceMonth
    ? parseLocalDate(`${referenceMonth}-01`)
    : parseLocalDate(todayIn(timeZone)).with({ day: 1 });

  const workdayDates = daysFrom(first, first.daysInMonth)
    .filter((day) => workdays.includes(weekdayOf(day)))
    .map(String);

  return {
    month: first.toPlainYearMonth().toString(),
    startDate: first.toString(),
    endDate: first.with({ day: first.daysInMonth }).toString(),
    workdayDates,
  };
}

function daysFrom(start: Temporal.PlainDate, count: number): Temporal.PlainDate[] {
  return Array.from({ length: count }, (_, i) => start.add({ days: i }));
}
