import { describe, expect, it } from "vitest";
import { todayStatus, type TodayDay, type TodayRecord } from "./today";

// The bot's /status numbers (getTodayStatus and its handler), and the screen's states.

const MIN = 60_000;
const at = (time: string) => new Date(`2026-12-24T${time}:00Z`);

function day(record: Partial<TodayRecord> | null, requiredMinutes = 528): TodayDay {
  return {
    date: "2026-12-24",
    timeZone: "Asia/Jerusalem",
    requiredMinutes,
    record: record && {
      recordType: "WORK",
      absencePortion: null,
      creditedMinutes: 0,
      expectedEndTime: null,
      periods: [],
      ...record,
    },
  };
}

describe("todayStatus", () => {
  it("before the first start: the required time, and the end if starting now", () => {
    const status = todayStatus(day(null), at("06:00"));
    expect(status).toMatchObject({
      state: "notStarted",
      workedMinutes: 0,
      countedMinutes: 0,
      remainingMinutes: 528,
      balanceMinutes: -528,
      periodsLeft: 4,
      canStart: true,
      goalReached: false,
    });
    expect(status.expectedEndTime).toEqual(new Date(at("06:00").getTime() + 528 * MIN));
  });

  it("while working: counts the open period up to now, with the saved expected end", () => {
    const expectedEndTime = new Date(at("06:03").getTime() + 528 * MIN);
    const status = todayStatus(
      day({ expectedEndTime, periods: [{ startTime: at("06:03"), endTime: null }] }),
      at("11:15"),
    );
    expect(status).toMatchObject({
      state: "working",
      workedMinutes: 312,
      remainingMinutes: 216,
      balanceMinutes: -216,
      expectedEndTime,
      canStart: false,
      periodsLeft: 3,
    });
  });

  it("sums every period of the day, the open one up to now", () => {
    const status = todayStatus(
      day({
        expectedEndTime: at("16:00"),
        periods: [
          { startTime: at("06:03"), endTime: at("09:30") },
          { startTime: at("10:15"), endTime: null },
        ],
      }),
      at("12:00"),
    );
    // 207 + 105.
    expect(status.workedMinutes).toBe(312);
  });

  it("never shows less than 0 remaining, and says the goal is reached", () => {
    const status = todayStatus(
      day({ expectedEndTime: at("14:48"), periods: [{ startTime: at("06:00"), endTime: null }] }),
      at("15:00"),
    );
    expect(status).toMatchObject({ remainingMinutes: 0, balanceMinutes: 12, goalReached: true });
  });

  it("counts a half day's credit toward the required time", () => {
    const status = todayStatus(
      day({
        recordType: "VACATION",
        absencePortion: "HALF",
        creditedMinutes: 264,
        expectedEndTime: at("10:24"),
        periods: [{ startTime: at("06:00"), endTime: null }],
      }),
      at("08:00"),
    );
    expect(status).toMatchObject({
      workedMinutes: 120,
      creditedMinutes: 264,
      countedMinutes: 384,
      remainingMinutes: 144,
      balanceMinutes: -144,
    });
  });

  it("on a half day not started yet: start is offered, ending after what is missing", () => {
    const status = todayStatus(
      day({ recordType: "HOLIDAY_EVE", absencePortion: "HALF", creditedMinutes: 264 }),
      at("06:00"),
    );
    expect(status).toMatchObject({ state: "notStarted", canStart: true });
    expect(status.expectedEndTime).toEqual(new Date(at("06:00").getTime() + 264 * MIN));
  });

  it("after stopping: the day's total and balance, and another period while there is room", () => {
    const status = todayStatus(
      day({
        periods: [
          { startTime: at("06:03"), endTime: at("09:30") },
          { startTime: at("10:15"), endTime: at("15:45") },
        ],
      }),
      at("18:00"),
    );
    expect(status).toMatchObject({
      state: "finished",
      workedMinutes: 537,
      balanceMinutes: 9,
      periodsLeft: 2,
      canStart: true,
      goalReached: false,
    });
  });

  it("offers no start once the day has 4 periods", () => {
    const periods = ["06", "08", "10", "12"].map((hour) => ({
      startTime: at(`${hour}:00`),
      endTime: at(`${hour}:30`),
    }));
    expect(todayStatus(day({ periods }), at("14:00"))).toMatchObject({
      state: "finished",
      periodsLeft: 0,
      canStart: false,
    });
  });

  it.each([
    ["HOLIDAY", "FULL"],
    ["VACATION", "FULL"],
    ["SICK", "FULL"],
    ["HOLIDAY_EVE", "FULL"],
    ["UNPAID_ABSENCE", "FULL"],
    ["ELECTION", "FULL"],
  ] as const)("offers no start on a full-day %s", (recordType, absencePortion) => {
    expect(
      todayStatus(day({ recordType, absencePortion, creditedMinutes: 528 }), at("06:00")),
    ).toMatchObject({ state: "fullDayAbsence", canStart: false });
  });

  it("uses the day's required minutes, as the server worked them out (Chol HaMoed)", () => {
    expect(todayStatus(day(null, 300), at("06:00")).remainingMinutes).toBe(300);
  });
});
