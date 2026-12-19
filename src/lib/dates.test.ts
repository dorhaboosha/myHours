import { describe, expect, it } from "vitest";
import { isAppError } from "@/modules/errors";
import {
  addMinutes,
  isValidTimeZone,
  localDateToUtcMidnight,
  localTimeToUtc,
  minutesBetween,
  parseLocalDate,
  todayIn,
  utcToLocalDate,
  utcToLocalTime,
  weekdayOf,
  workDateToLocalDate,
} from "./dates";

const invalidDate = (error: unknown) => isAppError(error, "INVALID_DATE_FORMAT");

describe("isValidTimeZone", () => {
  it("accepts IANA zone names", () => {
    expect(isValidTimeZone("Asia/Jerusalem")).toBe(true);
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
  });

  it("refuses anything else", () => {
    expect(isValidTimeZone("not-a-timezone")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
    expect(isValidTimeZone("GMT+3")).toBe(false);
  });
});

describe("localDateToUtcMidnight", () => {
  it("gives UTC midnight of the date", () => {
    expect(localDateToUtcMidnight("2026-06-15").toISOString()).toBe("2026-06-15T00:00:00.000Z");
  });

  it.each([
    ["a time component", "2026-06-15T10:30:00"],
    ["another shape", "15-06-2026"],
    ["a date that doesn't exist", "2026-02-30"],
    ["an empty string", ""],
  ])("refuses %s with INVALID_DATE_FORMAT", (_, value) => {
    let thrown: unknown;
    try {
      localDateToUtcMidnight(value);
    } catch (error) {
      thrown = error;
    }
    expect(invalidDate(thrown)).toBe(true);
  });

  it("accepts February 29 only in a leap year", () => {
    expect(parseLocalDate("2024-02-29").toString()).toBe("2024-02-29");
    expect(() => parseLocalDate("2026-02-29")).toThrow();
  });
});

describe("workDateToLocalDate", () => {
  it("reads a date column back as the same date", () => {
    expect(workDateToLocalDate(localDateToUtcMidnight("2026-12-31"))).toBe("2026-12-31");
  });
});

describe("localTimeToUtc", () => {
  it("turns a local date and HH:mm into a moment (Jerusalem in summer, UTC+3)", () => {
    expect(localTimeToUtc("2026-06-20", "17:30", "Asia/Jerusalem").toISOString()).toBe(
      "2026-06-20T14:30:00.000Z",
    );
  });

  it("uses the given date, not today", () => {
    expect(localTimeToUtc("2025-01-10", "09:00", "UTC").toISOString()).toBe(
      "2025-01-10T09:00:00.000Z",
    );
  });

  it("uses winter time in winter (UTC+2)", () => {
    expect(localTimeToUtc("2026-12-20", "08:00", "Asia/Jerusalem").toISOString()).toBe(
      "2026-12-20T06:00:00.000Z",
    );
  });

  it("moves a time skipped by the DST change forward, as Luxon does", () => {
    // Israel moved to summer time on Friday 2026-03-27 at 02:00, straight to 03:00.
    expect(localTimeToUtc("2026-03-27", "02:30", "Asia/Jerusalem").toISOString()).toBe(
      "2026-03-27T00:30:00.000Z",
    );
  });
});

describe("utcToLocalDate and utcToLocalTime", () => {
  it("read a moment in the time zone", () => {
    const moment = new Date("2026-06-20T21:30:00Z"); // 00:30 on the 21st in Jerusalem
    expect(utcToLocalDate(moment, "Asia/Jerusalem")).toBe("2026-06-21");
    expect(utcToLocalTime(moment, "Asia/Jerusalem")).toBe("00:30");
    expect(utcToLocalDate(moment, "America/New_York")).toBe("2026-06-20");
    expect(utcToLocalTime(moment, "America/New_York")).toBe("17:30");
  });
});

describe("todayIn", () => {
  it("is the date in the time zone, not on the server", () => {
    const now = new Date("2026-12-19T22:30:00Z"); // already the 20th in Jerusalem
    expect(todayIn("Asia/Jerusalem", now)).toBe("2026-12-20");
    expect(todayIn("UTC", now)).toBe("2026-12-19");
  });
});

describe("weekdayOf", () => {
  it("counts from Sunday = 0 to Saturday = 6", () => {
    expect(weekdayOf("2026-12-20")).toBe(0); // Sunday
    expect(weekdayOf("2026-12-24")).toBe(4); // Thursday
    expect(weekdayOf("2026-12-26")).toBe(6); // Saturday
  });
});

describe("minutesBetween and addMinutes", () => {
  it("count whole minutes, floored and never negative", () => {
    const start = new Date("2026-12-20T06:00:00Z");
    expect(minutesBetween(start, new Date("2026-12-20T14:48:59Z"))).toBe(528);
    expect(minutesBetween(start, new Date("2026-12-20T05:00:00Z"))).toBe(0);
    expect(addMinutes(start, 528).toISOString()).toBe("2026-12-20T14:48:00.000Z");
  });
});
