import { localDateToUtcMidnight } from "@/lib/dates";

/**
 * Chol HaMoed day ranges (inclusive) by Hebrew month, per the Israeli calendar (one
 * festival day, not two as in the diaspora), as in the bot:
 * - Sukkot: 16–21 Tishri (21 = Hoshana Raba).
 * - Pesach: 16–20 Nisan.
 */
const CHOL_HAMOED_RANGES: Record<string, { from: number; to: number }> = {
  Tishri: { from: 16, to: 21 },
  Nisan: { from: 16, to: 20 },
};

// ICU's Hebrew calendar, through Intl, as in the bot: temporal-polyfill's basic build
// has no Hebrew calendar (spec 13.1). Formatting in UTC matches the UTC-midnight Date,
// so no day shift can happen.
const hebrewDateFormat = new Intl.DateTimeFormat("en-u-ca-hebrew", {
  timeZone: "UTC",
  month: "long",
  day: "numeric",
});

/**
 * True when the date ("YYYY-MM-DD") is a Chol HaMoed day of Sukkot or Pesach, in any
 * year. Throws INVALID_DATE_FORMAT for a malformed date.
 */
export function isCholHamoed(date: string): boolean {
  const parts = hebrewDateFormat.formatToParts(localDateToUtcMidnight(date));
  const month = parts.find((p) => p.type === "month")?.value;
  const day = Number(parts.find((p) => p.type === "day")?.value);

  const range = month !== undefined ? CHOL_HAMOED_RANGES[month] : undefined;
  return range !== undefined && day >= range.from && day <= range.to;
}
