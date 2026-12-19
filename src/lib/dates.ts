// Dates and times, as in the bot's DateUtils, with Temporal instead of Luxon (spec 13.1).
// Local dates travel as "YYYY-MM-DD" strings and times as "HH:mm", as in the bot. Moments
// are JS Dates, as Prisma reads and writes them. "Today" always comes from the time zone
// in the settings, never from the server's clock zone.

import { Temporal } from "temporal-polyfill";
import { AppError } from "@/modules/errors";
import type { Weekday } from "@/config/app.config";

const LOCAL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** True for an IANA time zone name ("Asia/Jerusalem"); false for anything else. */
export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads a "YYYY-MM-DD" date. Strict, as in the bot: nothing but that shape, and only a
 * real calendar date ("2026-02-30" is refused). Throws INVALID_DATE_FORMAT.
 */
export function parseLocalDate(date: string): Temporal.PlainDate {
  if (!LOCAL_DATE_RE.test(date)) {
    throw new AppError("INVALID_DATE_FORMAT", `"${date}" is not a YYYY-MM-DD date string.`);
  }
  try {
    return Temporal.PlainDate.from(date, { overflow: "reject" });
  } catch {
    throw new AppError("INVALID_DATE_FORMAT", `"${date}" is not a valid calendar date.`);
  }
}

/**
 * A local date as the value of a `date` column (workDate): UTC midnight of that date, so
 * Prisma stores exactly that date. Throws INVALID_DATE_FORMAT.
 */
export function localDateToUtcMidnight(date: string): Date {
  return new Date(`${parseLocalDate(date).toString()}T00:00:00Z`);
}

/**
 * The local date stored in a `date` column (workDate). Read in UTC, the way it was
 * written: the bot read it in the user's time zone, which moves every date one day back
 * in a zone west of UTC (spec 20).
 */
export function workDateToLocalDate(workDate: Date): string {
  return workDate.toISOString().slice(0, 10);
}

/** Today's date in the time zone, "YYYY-MM-DD". */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return toInstant(now).toZonedDateTimeISO(timeZone).toPlainDate().toString();
}

/** The local date of a moment, in the time zone, "YYYY-MM-DD". */
export function utcToLocalDate(moment: Date, timeZone: string): string {
  return toInstant(moment).toZonedDateTimeISO(timeZone).toPlainDate().toString();
}

/** The local time of a moment, in the time zone, "HH:mm". */
export function utcToLocalTime(moment: Date, timeZone: string): string {
  const time = toInstant(moment).toZonedDateTimeISO(timeZone);
  return `${pad(time.hour)}:${pad(time.minute)}`;
}

/**
 * The moment of a local date and time ("HH:mm") in the time zone. Always on the given
 * date, never today (closing an earlier day, editing a day). A time that a DST change
 * skips moves forward by the gap, as in Luxon.
 */
export function localTimeToUtc(date: string, time: string, timeZone: string): Date {
  const [hour, minute] = time.split(":").map(Number);
  const zoned = parseLocalDate(date).toZonedDateTime({
    timeZone,
    plainTime: { hour, minute },
  });
  return new Date(zoned.epochMilliseconds);
}

/** 0 = Sunday … 6 = Saturday, as in the bot (Temporal: 1 = Monday … 7 = Sunday). */
export function weekdayOf(date: Temporal.PlainDate | string): Weekday {
  const plain = typeof date === "string" ? parseLocalDate(date) : date;
  return (plain.dayOfWeek % 7) as Weekday;
}

/** The moment a Date names, for Temporal. */
export function toInstant(moment: Date): Temporal.Instant {
  return Temporal.Instant.fromEpochMilliseconds(moment.getTime());
}

/** Whole minutes from start to end, never negative. */
export function minutesBetween(start: Date, end: Date): number {
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 60_000));
}

/** The moment a number of minutes after another. */
export function addMinutes(moment: Date, minutes: number): Date {
  return new Date(moment.getTime() + minutes * 60_000);
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}
