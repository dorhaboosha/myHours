import { describe, expect, it } from "vitest";
import { localDateToUtcMidnight } from "@/lib/dates";
import { aggregateSummary, type SummaryRecord } from "./aggregate";
import { getMonthWindow, getWeekWindow } from "./windows";

const TIME_ZONE = "Asia/Jerusalem";
const DAILY = 480;
const REQUIRED = { dailyRequiredMinutes: DAILY, cholHamoedRequiredMinutes: null };
// Wednesday June 10, 2026, in the week Sunday June 7 to Saturday June 13.
const REF_DATE = "2026-06-10";
const WEEK_DATES = ["2026-06-07", "2026-06-08", "2026-06-09", "2026-06-10", "2026-06-11"];

/** A day as the database stores it. */
function record(date: string, workedMinutes: number | null, creditedMinutes = 0): SummaryRecord {
  return { workDate: localDateToUtcMidnight(date), workedMinutes, creditedMinutes };
}

describe("getWeekWindow", () => {
  it("is the Sunday-to-Saturday week that holds the date", () => {
    const week = getWeekWindow([0, 1, 2, 3, 4], TIME_ZONE, REF_DATE);
    expect(week.calendarStart).toBe("2026-06-07");
    expect(week.calendarEnd).toBe("2026-06-13");
  });

  it("holds only the configured workdays", () => {
    expect(getWeekWindow([0, 1, 2, 3, 4], TIME_ZONE, REF_DATE).workdayDates).toEqual(WEEK_DATES);
  });

  it("starts and ends on the first and last workday", () => {
    const week = getWeekWindow([0, 1, 2, 3, 4], TIME_ZONE, REF_DATE);
    expect(week.startDate).toBe("2026-06-07");
    expect(week.endDate).toBe("2026-06-11");
  });

  it("works for Monday to Friday", () => {
    const week = getWeekWindow([1, 2, 3, 4, 5], TIME_ZONE, REF_DATE);
    expect(week.workdayDates[0]).toBe("2026-06-08");
    expect(week.workdayDates[4]).toBe("2026-06-12");
  });

  it("works from a Sunday and from a Saturday", () => {
    for (const date of ["2026-06-07", "2026-06-13"]) {
      const week = getWeekWindow([0, 1, 2, 3, 4], TIME_ZONE, date);
      expect(week.calendarStart).toBe("2026-06-07");
      expect(week.calendarEnd).toBe("2026-06-13");
    }
  });

  it("crosses a month and a year", () => {
    const week = getWeekWindow([0, 1, 2, 3, 4], TIME_ZONE, "2027-01-01");
    expect(week.workdayDates).toEqual([
      "2026-12-27",
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
    ]);
  });

  it("falls back to Sunday and Saturday when no day is a workday", () => {
    const week = getWeekWindow([], TIME_ZONE, REF_DATE);
    expect(week).toMatchObject({
      startDate: "2026-06-07",
      endDate: "2026-06-13",
      workdayDates: [],
    });
  });

  it("uses today in the time zone when no date is given", () => {
    const week = getWeekWindow([0, 1, 2, 3, 4, 5, 6], TIME_ZONE);
    expect(week.workdayDates).toHaveLength(7);
  });
});

describe("getMonthWindow", () => {
  it("covers all of June 2026", () => {
    const month = getMonthWindow([0, 1, 2, 3, 4], TIME_ZONE, "2026-06");
    expect(month).toMatchObject({
      month: "2026-06",
      startDate: "2026-06-01",
      endDate: "2026-06-30",
    });
  });

  it("has 22 Sunday-to-Thursday workdays in June 2026", () => {
    expect(getMonthWindow([0, 1, 2, 3, 4], TIME_ZONE, "2026-06").workdayDates).toHaveLength(22);
  });

  it("has 23 in December 2026: 202:24 at 8:48 a day", () => {
    const month = getMonthWindow([0, 1, 2, 3, 4], TIME_ZONE, "2026-12");
    expect(month.workdayDates).toHaveLength(23);
    const totals = aggregateSummary(month.workdayDates, [], {
      dailyRequiredMinutes: 528,
      cholHamoedRequiredMinutes: null,
    });
    expect(totals.requiredMinutes).toBe(202 * 60 + 24);
  });

  it("starts on Monday June 1 for Monday to Friday", () => {
    expect(getMonthWindow([1, 2, 3, 4, 5], TIME_ZONE, "2026-06").workdayDates[0]).toBe(
      "2026-06-01",
    );
  });

  it("ends on the 29th in a leap February", () => {
    const month = getMonthWindow([1, 2, 3, 4, 5], "UTC", "2024-02");
    expect(month.endDate).toBe("2024-02-29");
    expect(month.workdayDates).toHaveLength(21);
  });

  it("uses this month in the time zone when no month is given", () => {
    const month = getMonthWindow([0, 1, 2, 3, 4], TIME_ZONE);
    expect(month.startDate).toBe(`${month.month}-01`);
  });
});

describe("aggregateSummary", () => {
  it("adds the worked minutes of every day", () => {
    const totals = aggregateSummary(
      WEEK_DATES,
      WEEK_DATES.map((d) => record(d, 480)),
      REQUIRED,
    );
    expect(totals).toEqual({
      workdaysCount: 5,
      requiredMinutes: 2400,
      workedMinutes: 2400,
      creditedMinutes: 0,
      balanceMinutes: 0,
    });
  });

  it("counts a missing day as 0 worked", () => {
    const totals = aggregateSummary(
      WEEK_DATES,
      WEEK_DATES.slice(0, 3).map((d) => record(d, 480)),
      REQUIRED,
    );
    expect(totals.workedMinutes).toBe(3 * 480);
    expect(totals.balanceMinutes).toBe(-2 * 480);
  });

  it("uses the worked-so-far filled in for an open day", () => {
    const records = [
      ...WEEK_DATES.slice(0, 4).map((d) => record(d, 480)),
      record(WEEK_DATES[4], 120),
    ];
    const totals = aggregateSummary(WEEK_DATES, records, REQUIRED);
    expect(totals.workedMinutes).toBe(4 * 480 + 120);
    expect(totals.balanceMinutes).toBe(4 * 480 + 120 - 5 * 480);
  });

  it("counts an open day without its worked-so-far as 0", () => {
    expect(
      aggregateSummary([WEEK_DATES[0]], [record(WEEK_DATES[0], null)], REQUIRED).workedMinutes,
    ).toBe(0);
  });

  it("is all missing time with no records", () => {
    const totals = aggregateSummary(WEEK_DATES, [], REQUIRED);
    expect(totals.workedMinutes).toBe(0);
    expect(totals.balanceMinutes).toBe(-5 * DAILY);
  });

  it("is all zeros with no workdays", () => {
    expect(aggregateSummary([], [], REQUIRED)).toEqual({
      workdaysCount: 0,
      requiredMinutes: 0,
      workedMinutes: 0,
      creditedMinutes: 0,
      balanceMinutes: 0,
    });
  });

  it("leaves out a day that is not a workday", () => {
    const saturday = record("2026-06-13", 300);
    expect(aggregateSummary(WEEK_DATES, [saturday], REQUIRED).workedMinutes).toBe(0);
  });

  it("puts every day on its own date in a time zone west of UTC (the bot moved them a day back)", () => {
    const week = getWeekWindow([0, 1, 2, 3, 4], "America/New_York", REF_DATE);
    const totals = aggregateSummary(week.workdayDates, [record("2026-06-07", 480)], REQUIRED);
    expect(totals.workedMinutes).toBe(480);
  });

  describe("Chol HaMoed hours", () => {
    const CHOL_HAMOED = 420;
    const withOverride = { dailyRequiredMinutes: DAILY, cholHamoedRequiredMinutes: CHOL_HAMOED };
    // Sunday to Thursday of Sukkot 2026: all Chol HaMoed (16–20 Tishri).
    const sukkotWeek = ["2026-09-27", "2026-09-28", "2026-09-29", "2026-09-30", "2026-10-01"];
    // Pesach 2027: April 25–27 are Chol HaMoed, the 28th is the 7th day of Pesach (a
    // holiday, not Chol HaMoed), the 29th is an ordinary day.
    const mixedWeek = ["2027-04-25", "2027-04-26", "2027-04-27", "2027-04-28", "2027-04-29"];

    it("requires the Chol HaMoed hours on every Chol HaMoed day", () => {
      expect(aggregateSummary(sukkotWeek, [], withOverride).requiredMinutes).toBe(5 * CHOL_HAMOED);
    });

    it("mixes Chol HaMoed and ordinary days in one week", () => {
      expect(aggregateSummary(mixedWeek, [], withOverride).requiredMinutes).toBe(
        3 * CHOL_HAMOED + 2 * DAILY,
      );
    });

    it("gives overtime for a day longer than the Chol HaMoed hours", () => {
      const totals = aggregateSummary(
        sukkotWeek.slice(0, 1),
        [record(sukkotWeek[0], 480)],
        withOverride,
      );
      expect(totals.requiredMinutes).toBe(CHOL_HAMOED);
      expect(totals.balanceMinutes).toBe(480 - CHOL_HAMOED);
    });

    it("uses the daily hours on Chol HaMoed when none are set", () => {
      expect(aggregateSummary(sukkotWeek, [], REQUIRED).requiredMinutes).toBe(5 * DAILY);
    });
  });

  describe("absence credits", () => {
    const half = Math.floor(DAILY / 2);
    const restWorked = WEEK_DATES.slice(1).map((d) => record(d, DAILY));

    it("credits SICK as a full day: balance 0", () => {
      const totals = aggregateSummary(
        WEEK_DATES,
        [record(WEEK_DATES[0], 0, DAILY), ...restWorked],
        REQUIRED,
      );
      expect(totals).toMatchObject({
        workedMinutes: 4 * DAILY,
        creditedMinutes: DAILY,
        requiredMinutes: 5 * DAILY,
        balanceMinutes: 0,
      });
    });

    it("credits a HOLIDAY_EVE half day: the required time stays full, so the balance is negative", () => {
      const totals = aggregateSummary(
        WEEK_DATES,
        [record(WEEK_DATES[0], 0, half), ...restWorked],
        REQUIRED,
      );
      expect(totals).toMatchObject({
        workedMinutes: 4 * DAILY,
        creditedMinutes: half,
        requiredMinutes: 5 * DAILY,
        balanceMinutes: -half,
      });
    });

    it("credits UNPAID_ABSENCE as 0", () => {
      const totals = aggregateSummary(
        WEEK_DATES,
        [record(WEEK_DATES[0], 0, 0), ...restWorked],
        REQUIRED,
      );
      expect(totals.balanceMinutes).toBe(-DAILY);
    });

    it("mixes WORK, SICK, HOLIDAY_EVE, UNPAID_ABSENCE and a missing day", () => {
      const totals = aggregateSummary(
        WEEK_DATES,
        [
          record(WEEK_DATES[0], DAILY), // WORK
          record(WEEK_DATES[1], 0, DAILY), // SICK
          record(WEEK_DATES[2], 0, half), // HOLIDAY_EVE, half
          record(WEEK_DATES[3], 0, 0), // UNPAID_ABSENCE
          // WEEK_DATES[4] missing
        ],
        REQUIRED,
      );
      expect(totals).toMatchObject({
        workedMinutes: DAILY,
        creditedMinutes: DAILY + half,
        requiredMinutes: 5 * DAILY,
        balanceMinutes: DAILY + DAILY + half - 5 * DAILY,
      });
    });

    it("counts both the credit and the hours of a half-day absence", () => {
      const totals = aggregateSummary(
        WEEK_DATES,
        [record(WEEK_DATES[0], 240, half), ...restWorked],
        REQUIRED,
      );
      expect(totals.workedMinutes).toBe(4 * DAILY + 240);
      expect(totals.creditedMinutes).toBe(half);
      expect(totals.balanceMinutes).toBe(0);
    });
  });
});
