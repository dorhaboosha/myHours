import { describe, expect, it } from "vitest";
import {
  validateAccrualRate,
  validateBalance,
  validateCholHamoedHours,
  validateDailyHours,
  validateSettingsField,
  validateSetup,
  validateTimeZone,
  validateWorkdays,
} from "./validate";

// The bot's checks in /setup and /settings_edit (spec 5.1), plus the two the database
// needs: at least one minute, and no more than a day.

describe("validateDailyHours", () => {
  it("reads decimal hours below 60 and minutes from 60 on, as the bot", () => {
    expect(validateDailyHours("8.8")).toEqual({ ok: true, value: 528 });
    expect(validateDailyHours(" 9 ")).toEqual({ ok: true, value: 540 });
    expect(validateDailyHours("528")).toEqual({ ok: true, value: 528 });
    expect(validateDailyHours("60")).toEqual({ ok: true, value: 60 });
  });

  it("refuses what the bot refuses: nothing, text, 0 and below", () => {
    for (const raw of ["", "abc", "8h", "0", "-1", "Infinity"]) {
      expect(validateDailyHours(raw), raw).toEqual({ ok: false, error: "dailyHours" });
    }
  });

  it("refuses less than a minute and more than a day, which the database can't keep", () => {
    expect(validateDailyHours("0.001")).toEqual({ ok: false, error: "dailyHours" });
    expect(validateDailyHours("24")).toEqual({ ok: true, value: 1440 });
    expect(validateDailyHours("1440")).toEqual({ ok: true, value: 1440 });
    expect(validateDailyHours("1441")).toEqual({ ok: false, error: "dailyHours" });
    expect(validateDailyHours("25")).toEqual({ ok: false, error: "dailyHours" });
    // Below 60 it is hours: 59.5 hours, not minutes.
    expect(validateDailyHours("59.5")).toEqual({ ok: false, error: "dailyHours" });
  });
});

describe("validateCholHamoedHours", () => {
  it("reads like the daily hours, and 0 means as on a normal day", () => {
    expect(validateCholHamoedHours("6")).toEqual({ ok: true, value: 360 });
    expect(validateCholHamoedHours("360")).toEqual({ ok: true, value: 360 });
    expect(validateCholHamoedHours("0")).toEqual({ ok: true, value: null });
  });

  it("refuses nothing, text, a negative number, under a minute and over a day", () => {
    for (const raw of ["", "x", "-1", "0.001", "1441"]) {
      expect(validateCholHamoedHours(raw), raw).toEqual({ ok: false, error: "cholHamoedHours" });
    }
  });
});

describe("validateWorkdays", () => {
  it("keeps the days in week order, once each", () => {
    expect(validateWorkdays([4, 0, 2, 2])).toEqual({ ok: true, value: [0, 2, 4] });
    expect(validateWorkdays([6])).toEqual({ ok: true, value: [6] });
  });

  it("needs at least one day, each 0 to 6", () => {
    for (const raw of [[], [7], [-1], [1.5], ["1"], "0,1", null]) {
      expect(validateWorkdays(raw), JSON.stringify(raw)).toEqual({
        ok: false,
        error: "workdays",
      });
    }
  });
});

describe("validateTimeZone", () => {
  it("takes any IANA name, trimmed", () => {
    expect(validateTimeZone("Asia/Jerusalem")).toEqual({ ok: true, value: "Asia/Jerusalem" });
    expect(validateTimeZone(" Asia/Tokyo ")).toEqual({ ok: true, value: "Asia/Tokyo" });
  });

  it("refuses anything else", () => {
    for (const raw of ["", "  ", "Mars/Olympus", "Jerusalem"]) {
      expect(validateTimeZone(raw), raw).toEqual({ ok: false, error: "timeZone" });
    }
  });
});

describe("validateAccrualRate", () => {
  it("takes 0 and up, fractions too", () => {
    expect(validateAccrualRate("0")).toEqual({ ok: true, value: 0 });
    expect(validateAccrualRate("1.5")).toEqual({ ok: true, value: 1.5 });
    expect(validateAccrualRate("0.3")).toEqual({ ok: true, value: 0.3 });
  });

  it("refuses nothing, text and a negative number", () => {
    for (const raw of ["", "1.5days", "-0.5"]) {
      expect(validateAccrualRate(raw), raw).toEqual({ ok: false, error: "accrualRate" });
    }
  });
});

describe("validateBalance", () => {
  it("takes multiples of 0.5, negative too", () => {
    expect(validateBalance("12.5")).toEqual({ ok: true, value: 12.5 });
    expect(validateBalance("-2")).toEqual({ ok: true, value: -2 });
    expect(validateBalance("0")).toEqual({ ok: true, value: 0 });
  });

  it("refuses nothing, text and other fractions", () => {
    for (const raw of ["", "abc", "1.25", "0.3"]) {
      expect(validateBalance(raw), raw).toEqual({ ok: false, error: "balance" });
    }
  });
});

describe("validateSetup", () => {
  const filled = {
    dailyHours: "8.8",
    workdays: [0, 1, 2, 3, 4],
    timeZone: "Asia/Jerusalem",
    vacationAccrualRate: "1",
    sickAccrualRate: "1.5",
  };

  it("gives the values to save", () => {
    expect(validateSetup(filled)).toEqual({
      ok: true,
      values: {
        dailyRequiredMinutes: 528,
        workdays: [0, 1, 2, 3, 4],
        timeZone: "Asia/Jerusalem",
        vacationAccrualRate: 1,
        sickAccrualRate: 1.5,
      },
    });
  });

  it("takes an empty rate as the default, like 'skip' in the bot", () => {
    const result = validateSetup({ ...filled, vacationAccrualRate: " ", sickAccrualRate: "" });
    expect(result.ok && [result.values.vacationAccrualRate, result.values.sickAccrualRate]).toEqual(
      [1, 1.5],
    );
  });

  it("reports every field that can't be saved", () => {
    expect(
      validateSetup({
        dailyHours: "",
        workdays: [],
        timeZone: "nowhere",
        vacationAccrualRate: "-1",
        sickAccrualRate: "x",
      }),
    ).toEqual({
      ok: false,
      errors: {
        dailyHours: "dailyHours",
        workdays: "workdays",
        timeZone: "timeZone",
        vacationAccrualRate: "accrualRate",
        sickAccrualRate: "accrualRate",
      },
    });
  });
});

describe("validateSettingsField", () => {
  it("gives the update for the field", () => {
    expect(validateSettingsField("dailyRequiredMinutes", "9")).toEqual({
      ok: true,
      update: { field: "dailyRequiredMinutes", value: 540 },
    });
    expect(validateSettingsField("cholHamoedRequiredMinutes", "0")).toEqual({
      ok: true,
      update: { field: "cholHamoedRequiredMinutes", value: null },
    });
    expect(validateSettingsField("workdays", [1, 2, 3, 4, 5])).toEqual({
      ok: true,
      update: { field: "workdays", value: [1, 2, 3, 4, 5] },
    });
    expect(validateSettingsField("sickBalance", "-1.5")).toEqual({
      ok: true,
      update: { field: "sickBalance", value: -1.5 },
    });
  });

  it("refuses a value of the wrong kind", () => {
    expect(validateSettingsField("timeZone", 5)).toEqual({ ok: false, error: "timeZone" });
    expect(validateSettingsField("workdays", "0,1")).toEqual({ ok: false, error: "workdays" });
    expect(validateSettingsField("vacationAccrualRate", null)).toEqual({
      ok: false,
      error: "accrualRate",
    });
  });
});
