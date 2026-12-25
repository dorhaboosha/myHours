import { describe, expect, it } from "vitest";
import {
  formatBalance,
  formatDecimalDays,
  formatDayMonth,
  formatLongDate,
  formatMinutesAsDuration,
  formatMonthYear,
  ltrIsolate,
} from "./format";

describe("formatMinutesAsDuration", () => {
  it.each([
    [570, "09:30"],
    [42, "00:42"],
    [-80, "-01:20"],
    [0, "00:00"],
    [60, "01:00"],
    [528, "08:48"],
    [61, "01:01"],
    [12144, "202:24"],
  ])("%i → %s", (minutes, expected) => {
    expect(formatMinutesAsDuration(minutes)).toBe(expected);
  });
});

describe("formatBalance", () => {
  it.each([
    [42, "+00:42"],
    [-80, "-01:20"],
    [0, "00:00"],
    [135, "+02:15"],
    [-736, "-12:16"],
  ])("%i → %s", (minutes, expected) => {
    expect(formatBalance(minutes)).toBe(expected);
  });
});

describe("formatDecimalDays", () => {
  it.each([
    [1, "1"],
    [1.5, "1.5"],
    [0, "0"],
    [-2.5, "-2.5"],
    [-3, "-3"],
    [0.3 * 3, "0.9"], // not 0.8999999999999999
  ])("%d → %s", (value, expected) => {
    expect(formatDecimalDays(value)).toBe(expected);
  });
});

describe("formatLongDate", () => {
  it.each([
    ["2026-12-24", "יום חמישי, 24 בדצמבר"],
    ["2027-01-01", "יום שישי, 1 בינואר"],
  ])("%s → %s", (date, expected) => {
    expect(formatLongDate(date)).toBe(expected);
  });
});

describe("formatMonthYear", () => {
  it.each([
    ["2026-12", "דצמבר 2026"],
    ["2027-01", "ינואר 2027"],
  ])("%s → %s", (month, expected) => {
    expect(formatMonthYear(month)).toBe(expected);
  });
});

describe("formatDayMonth", () => {
  it.each([
    ["2026-12-23", "23 בדצמבר"],
    ["2027-02-01", "1 בפברואר"],
  ])("%s → %s", (date, expected) => {
    expect(formatDayMonth(date)).toBe(expected);
  });
});

describe("ltrIsolate", () => {
  it("wraps the text in a left-to-right isolate", () => {
    expect(ltrIsolate("08:00–12:00")).toBe("\u206608:00–12:00\u2069");
  });
});
