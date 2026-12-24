// Reading what the user types, as in the bot's setup and settings flows: decimal hours,
// rates, balances and HH:mm times. Shared by the forms and the Server Actions.

import type { Weekday } from "@/config/app.config";

/** A valid HH:mm time (00:00–23:59). */
export const HH_MM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A valid start–end range ("09:00-17:30"), capturing each side. */
export const HH_MM_RANGE_RE = /^((?:[01]\d|2[0-3]):[0-5]\d)-((?:[01]\d|2[0-3]):[0-5]\d)$/;

/**
 * A number typed by the user, or null. Strict, unlike parseFloat: "1.5days", "" and
 * "Infinity" are refused.
 */
export function parseStrictNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/** Decimal hours as whole minutes, rounded: 8.8 → 528 (8:48). */
export function decimalHoursToMinutes(hours: number): number {
  return Math.round(hours * 60);
}

/**
 * The daily hours as the bot reads them: below 60 the number is decimal hours (8.8 →
 * 528), from 60 on it is already minutes (528 → 528). Only a number above 0.
 */
export function dailyHoursToMinutes(value: number): number | null {
  if (!(value > 0)) return null;
  return value < 60 ? decimalHoursToMinutes(value) : Math.round(value);
}

/**
 * The Chol HaMoed hours, read like the daily hours, where 0 clears them (the daily hours
 * apply). Undefined for a negative number.
 */
export function cholHamoedHoursToMinutes(value: number): number | null | undefined {
  if (!(value >= 0)) return undefined;
  if (value === 0) return null;
  return value < 60 ? decimalHoursToMinutes(value) : Math.round(value);
}

/** True for a multiple of 0.5 (1, 1.5, -2.5, 0): leave balances and debits. */
export function isMultipleOfHalf(n: number): boolean {
  return Number.isFinite(n) && Math.abs(n * 2 - Math.round(n * 2)) < 1e-9;
}

/** True when the day is one of the configured workdays. */
export function isWorkday(day: Weekday, workdays: readonly Weekday[]): boolean {
  return workdays.includes(day);
}
