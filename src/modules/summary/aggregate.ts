import { workDateToLocalDate } from "@/lib/dates";
import {
  requiredMinutesFor,
  type RequiredMinutesSettings,
} from "@/modules/workday/required-minutes";

/** The fields of a day a summary reads. */
export type SummaryRecord = {
  workDate: Date;
  workedMinutes: number | null;
  creditedMinutes: number;
};

export type SummaryTotals = {
  workdaysCount: number;
  requiredMinutes: number;
  workedMinutes: number;
  creditedMinutes: number;
  balanceMinutes: number;
};

/**
 * The totals of a week or month over its workdays, as in the bot (spec 10):
 * - Required: each workday's required minutes (the Chol HaMoed hours on Chol HaMoed
 *   days, when set).
 * - Each day adds its worked minutes and the minutes its absence credits; a half-day
 *   absence can add both. A day still open must come with its worked-so-far filled in.
 * - A workday with no record adds nothing but its required minutes.
 * - Records on days that are not workdays are left out.
 *
 * balance = worked + credited − required.
 */
export function aggregateSummary(
  workdayDates: readonly string[],
  records: readonly SummaryRecord[],
  settings: RequiredMinutesSettings,
): SummaryTotals {
  const byDate = new Map(records.map((record) => [workDateToLocalDate(record.workDate), record]));

  let requiredMinutes = 0;
  let workedMinutes = 0;
  let creditedMinutes = 0;

  for (const date of workdayDates) {
    const record = byDate.get(date);
    requiredMinutes += requiredMinutesFor(settings, date);
    workedMinutes += record?.workedMinutes ?? 0;
    creditedMinutes += record?.creditedMinutes ?? 0;
  }

  return {
    workdaysCount: workdayDates.length,
    requiredMinutes,
    workedMinutes,
    creditedMinutes,
    balanceMinutes: workedMinutes + creditedMinutes - requiredMinutes,
  };
}
