// The checks on each settings field, as in the bot's /setup and /settings_edit flows
// (spec 5.1). Pure, so the forms and the Server Actions share them. Each takes what the
// user typed or picked and gives the value to save, or the reason it can't be saved.

import { appConfig, type Weekday } from "@/config/app.config";
import { isValidTimeZone } from "@/lib/dates";
import {
  cholHamoedHoursToMinutes,
  dailyHoursToMinutes,
  isMultipleOfHalf,
  parseStrictNumber,
} from "./input";

/** Why a field can't be saved; each has its message in messages/he.json (settings.errors). */
export type SettingsFieldError =
  "dailyHours" | "cholHamoedHours" | "workdays" | "timeZone" | "accrualRate" | "balance";

export type FieldResult<T> = { ok: true; value: T } | { ok: false; error: SettingsFieldError };

/**
 * The most a day can require: 24 hours. The bot has no upper limit, but the column is a
 * 32-bit integer and anything over a day is a typo; the bot would have stored it.
 */
export const MAX_REQUIRED_MINUTES = 24 * 60;

function inDayRange(minutes: number): boolean {
  return minutes >= 1 && minutes <= MAX_REQUIRED_MINUTES;
}

/**
 * The daily hours: above 0, in decimal hours (8.8 = 8:48) or, from 60 on, in minutes. A
 * value that rounds to 0 minutes is refused too: the database requires at least one.
 */
export function validateDailyHours(raw: string): FieldResult<number> {
  const value = parseStrictNumber(raw);
  const minutes = value === null ? null : dailyHoursToMinutes(value);
  if (minutes === null || !inDayRange(minutes)) return { ok: false, error: "dailyHours" };
  return { ok: true, value: minutes };
}

/** The Chol HaMoed hours, read like the daily hours; 0 clears them (null: as on a normal day). */
export function validateCholHamoedHours(raw: string): FieldResult<number | null> {
  const value = parseStrictNumber(raw);
  const minutes = value === null ? undefined : cholHamoedHoursToMinutes(value);
  if (minutes === undefined || (minutes !== null && !inDayRange(minutes))) {
    return { ok: false, error: "cholHamoedHours" };
  }
  return { ok: true, value: minutes };
}

/**
 * The workdays: at least one, each 0 (Sunday) to 6 (Saturday). Kept in week order without
 * repeats; the bot kept a typed list as typed, but the app's form can't repeat a day.
 */
export function validateWorkdays(raw: unknown): FieldResult<Weekday[]> {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: "workdays" };
  if (!raw.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)) {
    return { ok: false, error: "workdays" };
  }
  const days = [...new Set(raw as Weekday[])].sort((a, b) => a - b);
  return { ok: true, value: days };
}

/** One of the listed zones, or any valid IANA name ("Asia/Tokyo"), saved as typed. */
export function validateTimeZone(raw: string): FieldResult<string> {
  const zone = raw.trim();
  if (!isValidTimeZone(zone)) return { ok: false, error: "timeZone" };
  return { ok: true, value: zone };
}

/** Days added each month: 0 or more. */
export function validateAccrualRate(raw: string): FieldResult<number> {
  const value = parseStrictNumber(raw);
  if (value === null || value < 0) return { ok: false, error: "accrualRate" };
  return { ok: true, value };
}

/** A leave balance typed over the current one: a multiple of 0.5, and may be negative. */
export function validateBalance(raw: string): FieldResult<number> {
  const value = parseStrictNumber(raw);
  if (value === null || !isMultipleOfHalf(value)) return { ok: false, error: "balance" };
  return { ok: true, value };
}

/** What the first-time setup saves (spec 5.2). */
export type SetupValues = {
  dailyRequiredMinutes: number;
  workdays: Weekday[];
  timeZone: string;
  vacationAccrualRate: number;
  sickAccrualRate: number;
};

export type SetupInput = {
  dailyHours: string;
  workdays: unknown;
  timeZone: string;
  vacationAccrualRate: string;
  sickAccrualRate: string;
};

export type SetupResult =
  | { ok: true; values: SetupValues }
  | { ok: false; errors: Partial<Record<keyof SetupInput, SettingsFieldError>> };

/**
 * The whole setup form. An empty rate means the default, like "skip" in the bot's
 * /setup; every other field is required.
 */
export function validateSetup(input: SetupInput): SetupResult {
  const rate = (raw: string, fallback: number): FieldResult<number> =>
    raw.trim() === "" ? { ok: true, value: fallback } : validateAccrualRate(raw);

  const dailyHours = validateDailyHours(input.dailyHours);
  const workdays = validateWorkdays(input.workdays);
  const timeZone = validateTimeZone(input.timeZone);
  const vacation = rate(input.vacationAccrualRate, appConfig.settings.defaultVacationAccrualRate);
  const sick = rate(input.sickAccrualRate, appConfig.settings.defaultSickAccrualRate);

  if (dailyHours.ok && workdays.ok && timeZone.ok && vacation.ok && sick.ok) {
    return {
      ok: true,
      values: {
        dailyRequiredMinutes: dailyHours.value,
        workdays: workdays.value,
        timeZone: timeZone.value,
        vacationAccrualRate: vacation.value,
        sickAccrualRate: sick.value,
      },
    };
  }
  const errors: Partial<Record<keyof SetupInput, SettingsFieldError>> = {};
  if (!dailyHours.ok) errors.dailyHours = dailyHours.error;
  if (!workdays.ok) errors.workdays = workdays.error;
  if (!timeZone.ok) errors.timeZone = timeZone.error;
  if (!vacation.ok) errors.vacationAccrualRate = vacation.error;
  if (!sick.ok) errors.sickAccrualRate = sick.error;
  return { ok: false, errors };
}

/** One field changed from the settings screen, as the bot's /settings_edit changes one. */
export type SettingsField =
  | "dailyRequiredMinutes"
  | "cholHamoedRequiredMinutes"
  | "workdays"
  | "timeZone"
  | "vacationAccrualRate"
  | "sickAccrualRate"
  | "vacationBalance"
  | "sickBalance";

export const SETTINGS_FIELDS: readonly SettingsField[] = [
  "dailyRequiredMinutes",
  "cholHamoedRequiredMinutes",
  "workdays",
  "timeZone",
  "vacationAccrualRate",
  "sickAccrualRate",
  "vacationBalance",
  "sickBalance",
];

export type SettingsUpdate =
  | { field: "dailyRequiredMinutes"; value: number }
  | { field: "cholHamoedRequiredMinutes"; value: number | null }
  | { field: "workdays"; value: Weekday[] }
  | { field: "timeZone"; value: string }
  | { field: "vacationAccrualRate" | "sickAccrualRate"; value: number }
  | { field: "vacationBalance" | "sickBalance"; value: number };

/** Reads one field from the settings screen. Workdays come as a list; the rest as text. */
export function validateSettingsField(
  field: SettingsField,
  raw: unknown,
): { ok: true; update: SettingsUpdate } | { ok: false; error: SettingsFieldError } {
  if (field === "workdays") {
    const result = validateWorkdays(raw);
    return result.ok ? { ok: true, update: { field, value: result.value } } : result;
  }
  const text = typeof raw === "string" ? raw : "";
  switch (field) {
    case "dailyRequiredMinutes": {
      const result = validateDailyHours(text);
      return result.ok ? { ok: true, update: { field, value: result.value } } : result;
    }
    case "cholHamoedRequiredMinutes": {
      const result = validateCholHamoedHours(text);
      return result.ok ? { ok: true, update: { field, value: result.value } } : result;
    }
    case "timeZone": {
      const result = validateTimeZone(text);
      return result.ok ? { ok: true, update: { field, value: result.value } } : result;
    }
    case "vacationAccrualRate":
    case "sickAccrualRate": {
      const result = validateAccrualRate(text);
      return result.ok ? { ok: true, update: { field, value: result.value } } : result;
    }
    case "vacationBalance":
    case "sickBalance": {
      const result = validateBalance(text);
      return result.ok ? { ok: true, update: { field, value: result.value } } : result;
    }
  }
}
