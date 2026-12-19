import { describe, expect, it } from "vitest";
import {
  HH_MM_RANGE_RE,
  HH_MM_RE,
  cholHamoedHoursToMinutes,
  dailyHoursToMinutes,
  decimalHoursToMinutes,
  isMultipleOfHalf,
  isWorkday,
  parseStrictNumber,
} from "./input";

describe("parseStrictNumber", () => {
  it("reads a clean number, with spaces around it", () => {
    expect(parseStrictNumber("8.8")).toBe(8.8);
    expect(parseStrictNumber(" -2.5 ")).toBe(-2.5);
    expect(parseStrictNumber("0")).toBe(0);
  });

  it("refuses anything else", () => {
    for (const raw of ["", "  ", "1.5days", "abc", "Infinity", "NaN", "1,5"]) {
      expect(parseStrictNumber(raw), raw).toBeNull();
    }
  });
});

describe("decimalHoursToMinutes", () => {
  it("converts and rounds", () => {
    expect(decimalHoursToMinutes(8.8)).toBe(528);
    expect(decimalHoursToMinutes(8)).toBe(480);
    expect(decimalHoursToMinutes(0.5)).toBe(30);
    expect(decimalHoursToMinutes(8.783333)).toBe(527);
    expect(decimalHoursToMinutes(0)).toBe(0);
  });
});

describe("dailyHoursToMinutes", () => {
  it("reads a number below 60 as hours and from 60 on as minutes", () => {
    expect(dailyHoursToMinutes(8.8)).toBe(528);
    expect(dailyHoursToMinutes(59)).toBe(3540);
    expect(dailyHoursToMinutes(60)).toBe(60);
    expect(dailyHoursToMinutes(528)).toBe(528);
    expect(dailyHoursToMinutes(527.6)).toBe(528);
  });

  it("refuses 0 and below", () => {
    expect(dailyHoursToMinutes(0)).toBeNull();
    expect(dailyHoursToMinutes(-1)).toBeNull();
    expect(dailyHoursToMinutes(Number.NaN)).toBeNull();
  });
});

describe("cholHamoedHoursToMinutes", () => {
  it("reads like the daily hours, and 0 clears them", () => {
    expect(cholHamoedHoursToMinutes(7)).toBe(420);
    expect(cholHamoedHoursToMinutes(420)).toBe(420);
    expect(cholHamoedHoursToMinutes(0)).toBeNull();
  });

  it("refuses a negative number", () => {
    expect(cholHamoedHoursToMinutes(-1)).toBeUndefined();
  });
});

describe("isMultipleOfHalf", () => {
  it("is true for whole numbers and halves", () => {
    for (const n of [0, 1, -3, 0.5, 1.5, -2.5, 1.5 - 1])
      expect(isMultipleOfHalf(n), String(n)).toBe(true);
  });

  it("is false for other decimals, NaN and Infinity", () => {
    for (const n of [0.3, 1.25, -1.1, Number.NaN, Infinity, -Infinity]) {
      expect(isMultipleOfHalf(n), String(n)).toBe(false);
    }
  });
});

describe("isWorkday", () => {
  it("checks the configured days", () => {
    expect(isWorkday(0, [0, 1, 2, 3, 4])).toBe(true);
    expect(isWorkday(5, [0, 1, 2, 3, 4])).toBe(false);
    expect(isWorkday(5, [1, 2, 3, 4, 5])).toBe(true);
    expect(isWorkday(1, [])).toBe(false);
  });
});

describe("HH:mm", () => {
  it("accepts 00:00 to 23:59 only", () => {
    for (const time of ["00:00", "09:05", "23:59"]) expect(HH_MM_RE.test(time), time).toBe(true);
    for (const time of ["24:00", "9:05", "09:60", "0905", "09:05 "]) {
      expect(HH_MM_RE.test(time), time).toBe(false);
    }
  });

  it("reads a range into its two times", () => {
    expect("09:00-17:30".match(HH_MM_RANGE_RE)?.slice(1)).toEqual(["09:00", "17:30"]);
    expect(HH_MM_RANGE_RE.test("09:00 - 17:30")).toBe(false);
    expect(HH_MM_RANGE_RE.test("09:00-24:00")).toBe(false);
  });
});
