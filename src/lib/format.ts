// Numbers as the bot shows them. Wrap the results in a left-to-right element in the
// right-to-left UI, so the sign stays in front.

/** Minutes as HH:mm, with a leading "-" when negative: 570 → "09:30", -80 → "-01:20". */
export function formatMinutesAsDuration(minutes: number): string {
  const sign = minutes < 0 ? "-" : "";
  const abs = Math.abs(minutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return `${sign}${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

/** A balance in minutes, with "+" when positive: 42 → "+00:42", -80 → "-01:20", 0 → "00:00". */
export function formatBalance(minutes: number): string {
  const formatted = formatMinutesAsDuration(minutes);
  return minutes > 0 ? `+${formatted}` : formatted;
}

/**
 * Days (a rate or a leave balance): whole numbers without a decimal, others with one,
 * no "+": 1 → "1", 1.5 → "1.5", -2.5 → "-2.5".
 */
export function formatDecimalDays(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

const longDate = new Intl.DateTimeFormat("he-IL", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

/** A local date ("YYYY-MM-DD") in words: "2026-12-24" → "יום חמישי, 24 בדצמבר". */
export function formatLongDate(date: string): string {
  return longDate.format(new Date(`${date}T00:00:00Z`));
}

const monthYear = new Intl.DateTimeFormat("he-IL", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** A month ("YYYY-MM") in words: "2026-12" → "דצמבר 2026". */
export function formatMonthYear(month: string): string {
  return monthYear.format(new Date(`${month}-01T00:00:00Z`));
}

const dayMonth = new Intl.DateTimeFormat("he-IL", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

/** A local date ("YYYY-MM-DD") as a day and month: "2026-12-23" → "23 בדצמבר". */
export function formatDayMonth(date: string): string {
  return dayMonth.format(new Date(`${date}T00:00:00Z`));
}

/**
 * Text that reads left to right inside a Hebrew sentence (a time range, a negative
 * number), wrapped in Unicode directional isolates: otherwise "08:00–12:00" shows as
 * "12:00–08:00" and "-1" as "1-".
 */
export function ltrIsolate(text: string): string {
  return `\u2066${text}\u2069`;
}
