import { isCholHamoed } from "./chol-hamoed";

/** The settings fields that decide how many minutes a day requires. */
export type RequiredMinutesSettings = {
  dailyRequiredMinutes: number;
  cholHamoedRequiredMinutes: number | null;
};

/**
 * The minutes a date ("YYYY-MM-DD") requires: the Chol HaMoed hours on a Chol HaMoed
 * day when they are set, otherwise the daily hours.
 */
export function requiredMinutesFor(settings: RequiredMinutesSettings, date: string): number {
  if (settings.cholHamoedRequiredMinutes !== null && isCholHamoed(date)) {
    return settings.cholHamoedRequiredMinutes;
  }
  return settings.dailyRequiredMinutes;
}
