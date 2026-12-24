import { describe, expect, it } from "vitest";
import { isAppError } from "@/modules/errors";
import { isCholHamoed } from "./chol-hamoed";
import { requiredMinutesFor } from "./required-minutes";

describe("isCholHamoed", () => {
  it("covers Sukkot Chol HaMoed 2026 (16–21 Tishri), including Hoshana Raba", () => {
    for (const date of [
      "2026-09-27",
      "2026-09-28",
      "2026-09-29",
      "2026-09-30",
      "2026-10-01",
      "2026-10-02",
    ]) {
      expect(isCholHamoed(date), date).toBe(true);
    }
  });

  it("excludes the first day of Sukkot and Shemini Atzeret", () => {
    expect(isCholHamoed("2026-09-26")).toBe(false); // 15 Tishri
    expect(isCholHamoed("2026-10-03")).toBe(false); // 22 Tishri
  });

  it("covers Pesach Chol HaMoed 2027 (16–20 Nisan) in a Hebrew leap year", () => {
    // 5787 is a leap year (Adar I and Adar II): Nisan must still be found.
    expect(isCholHamoed("2027-04-22")).toBe(false); // 15 Nisan
    for (const date of ["2027-04-23", "2027-04-24", "2027-04-25", "2027-04-26", "2027-04-27"]) {
      expect(isCholHamoed(date), date).toBe(true);
    }
    expect(isCholHamoed("2027-04-28")).toBe(false); // 21 Nisan (Shvi'i shel Pesach)
  });

  it("covers Pesach Chol HaMoed 2025 in a non-leap year", () => {
    expect(isCholHamoed("2025-04-13")).toBe(false); // 15 Nisan
    expect(isCholHamoed("2025-04-14")).toBe(true); // 16 Nisan
    expect(isCholHamoed("2025-04-18")).toBe(true); // 20 Nisan
    expect(isCholHamoed("2025-04-19")).toBe(false); // 21 Nisan
  });

  it("is false on ordinary days and other holidays", () => {
    expect(isCholHamoed("2026-06-15")).toBe(false);
    expect(isCholHamoed("2026-09-21")).toBe(false); // Yom Kippur
    expect(isCholHamoed("2026-09-12")).toBe(false); // Rosh Hashana
  });

  it("has no Chol HaMoed in December 2026", () => {
    for (let day = 1; day <= 31; day += 1) {
      expect(isCholHamoed(`2026-12-${String(day).padStart(2, "0")}`)).toBe(false);
    }
  });

  it("throws INVALID_DATE_FORMAT for a malformed date", () => {
    expect(() => isCholHamoed("27-09-2026")).toThrow();
    try {
      isCholHamoed("27-09-2026");
    } catch (error) {
      expect(isAppError(error, "INVALID_DATE_FORMAT")).toBe(true);
    }
  });
});

describe("requiredMinutesFor", () => {
  const withOverride = { dailyRequiredMinutes: 528, cholHamoedRequiredMinutes: 420 };
  const withoutOverride = { dailyRequiredMinutes: 528, cholHamoedRequiredMinutes: null };

  it("is the Chol HaMoed minutes on a Chol HaMoed day, when set", () => {
    expect(requiredMinutesFor(withOverride, "2026-09-27")).toBe(420);
  });

  it("is the daily minutes on an ordinary day, even when they are set", () => {
    expect(requiredMinutesFor(withOverride, "2026-10-04")).toBe(528);
  });

  it("is the daily minutes on a Chol HaMoed day when they are not set", () => {
    expect(requiredMinutesFor(withoutOverride, "2026-09-27")).toBe(528);
  });
});
