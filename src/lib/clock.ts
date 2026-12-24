// Moments and minutes without Temporal, for code that also runs in the browser (the live
// "today" screen): Intl does the time zones, so the polyfill stays out of the page.
// lib/dates.ts holds the rest, for the server.

/** Whole minutes from start to end, never negative. */
export function minutesBetween(start: Date, end: Date): number {
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 60_000));
}

/** The moment a number of minutes after another. */
export function addMinutes(moment: Date, minutes: number): Date {
  return new Date(moment.getTime() + minutes * 60_000);
}

const timeFormats = new Map<string, Intl.DateTimeFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();

function cached(
  cache: Map<string, Intl.DateTimeFormat>,
  timeZone: string,
  create: () => Intl.DateTimeFormat,
) {
  let format = cache.get(timeZone);
  if (!format) {
    format = create();
    cache.set(timeZone, format);
  }
  return format;
}

/** The local time of a moment in the time zone, "HH:mm" (24 hours, as the bot shows it). */
export function formatClockTime(moment: Date, timeZone: string): string {
  const format = cached(
    timeFormats,
    timeZone,
    () =>
      new Intl.DateTimeFormat("en-GB", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }),
  );
  return format.format(moment);
}

/** The local date of a moment in the time zone, "YYYY-MM-DD". */
export function localDateOf(moment: Date, timeZone: string): string {
  const format = cached(
    dateFormats,
    timeZone,
    () =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }),
  );
  const parts = Object.fromEntries(format.formatToParts(moment).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
