// The monthly leave accrual, as in the bot's accrualUtils, with Temporal instead of Luxon.

import { Temporal } from "temporal-polyfill";
import { toInstant } from "@/lib/dates";

/** The settings fields the accrual reads. */
export type AccrualSettingsInput = {
  timeZone: string;
  /** When the settings were first set up: the anchor until the first catch-up. */
  createdAt: Date;
  /** Null until the first catch-up. */
  accrualAnchorAt: Date | null;
  /** Null until the first catch-up. */
  accrualAppliedThrough: Date | null;
  vacationAccrualRate: number;
  sickAccrualRate: number;
};

export type AccrualCatchUpResult = {
  /** The anchor to save (unchanged, unless this was the first catch-up). */
  accrualAnchorAt: Date;
  /** The new "applied through" mark to save: the start of a month, in the time zone. */
  accrualAppliedThrough: Date;
  /** Days to add to each balance; 0 when nothing is owed. */
  vacationDelta: number;
  sickDelta: number;
  /** Whether to save the result: something is owed, or the anchor was just set. */
  changed: boolean;
};

/** Rounded to one decimal place, against drift from repeated additions. */
function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Midnight at the start of the moment's month, in the time zone. */
function startOfMonth(moment: Temporal.ZonedDateTime): Temporal.ZonedDateTime {
  return moment.toPlainDate().with({ day: 1 }).toZonedDateTime({ timeZone: moment.timeZoneId });
}

/** Whole calendar months from one month start to a later one. */
function monthsBetween(from: Temporal.ZonedDateTime, to: Temporal.ZonedDateTime): number {
  return to.year * 12 + to.month - (from.year * 12 + from.month);
}

/**
 * The vacation and sick days owed since the accrual was last applied (spec 9). There is
 * no scheduled job: this runs whenever a balance is read. A month is credited on the 1st
 * of the next calendar month in the user's time zone, not 30 days later.
 *
 * On the first run (no anchor yet, e.g. after the import from the bot), the anchor is
 * the settings' createdAt, so the whole gap since then is credited at once.
 */
export function computeLeaveAccrualCatchUp(
  settings: AccrualSettingsInput,
  now: Date = new Date(),
): AccrualCatchUpResult {
  const zone = settings.timeZone;
  const inZone = (moment: Date) => toInstant(moment).toZonedDateTimeISO(zone);
  const currentMonthStart = startOfMonth(inZone(now));

  const isFirstTouch = settings.accrualAnchorAt === null || settings.accrualAppliedThrough === null;
  const anchor = inZone(isFirstTouch ? settings.createdAt : settings.accrualAnchorAt!);
  const appliedThrough = startOfMonth(
    isFirstTouch ? anchor : inZone(settings.accrualAppliedThrough!),
  );

  const toDate = (moment: Temporal.ZonedDateTime) => new Date(moment.epochMilliseconds);

  if (currentMonthStart.epochMilliseconds <= appliedThrough.epochMilliseconds) {
    return {
      accrualAnchorAt: toDate(anchor),
      accrualAppliedThrough: toDate(appliedThrough),
      vacationDelta: 0,
      sickDelta: 0,
      changed: isFirstTouch,
    };
  }

  const months = monthsBetween(appliedThrough, currentMonthStart);
  return {
    accrualAnchorAt: toDate(anchor),
    accrualAppliedThrough: toDate(currentMonthStart),
    vacationDelta: round1(settings.vacationAccrualRate * months),
    sickDelta: round1(settings.sickAccrualRate * months),
    changed: true,
  };
}

/**
 * The accrual bookkeeping for settings created now, as the bot's /setup sets it: the
 * anchor is now, and the current month counts as already applied, so the first month is
 * credited on the 1st of the next month.
 */
export function initialAccrual(
  timeZone: string,
  now: Date = new Date(),
): {
  accrualAnchorAt: Date;
  accrualAppliedThrough: Date;
} {
  const monthStart = startOfMonth(toInstant(now).toZonedDateTimeISO(timeZone));
  return { accrualAnchorAt: now, accrualAppliedThrough: new Date(monthStart.epochMilliseconds) };
}
