import { describe, expect, it } from "vitest";
import {
  calcBalance,
  calcExpectedEndTime,
  calcPeriodsWorkedMinutes,
  calcRemainingMinutes,
  calcWorkedMinutes,
  toWorkPeriodViews,
} from "./time";

const at = (time: string) => new Date(`2026-12-20T${time}:00Z`);

describe("calcExpectedEndTime", () => {
  it("adds the required minutes to the first start", () => {
    expect(calcExpectedEndTime(at("06:00"), 528).toISOString()).toBe("2026-12-20T14:48:00.000Z");
  });
});

describe("calcWorkedMinutes", () => {
  it("counts whole minutes, never negative", () => {
    expect(calcWorkedMinutes(at("06:00"), at("14:48"))).toBe(528);
    expect(calcWorkedMinutes(at("14:48"), at("06:00"))).toBe(0);
  });
});

describe("calcPeriodsWorkedMinutes", () => {
  const now = at("16:30");

  it("adds closed periods, and an open one up to now", () => {
    const periods = [
      { startTime: at("06:00"), endTime: at("10:00") },
      { startTime: at("15:00"), endTime: null },
    ];
    expect(calcPeriodsWorkedMinutes(periods, now)).toBe(240 + 90);
  });

  it("floors each period on its own, as the bot does", () => {
    const periods = [
      { startTime: new Date("2026-12-20T06:00:00Z"), endTime: new Date("2026-12-20T06:00:59Z") },
      { startTime: new Date("2026-12-20T07:00:00Z"), endTime: new Date("2026-12-20T07:00:59Z") },
    ];
    expect(calcPeriodsWorkedMinutes(periods, now)).toBe(0);
  });

  it("is 0 for no periods", () => {
    expect(calcPeriodsWorkedMinutes([], now)).toBe(0);
  });
});

describe("calcBalance and calcRemainingMinutes", () => {
  it("give overtime, missing time, and the time left", () => {
    expect(calcBalance(600, 528)).toBe(72);
    expect(calcBalance(500, 528)).toBe(-28);
    expect(calcRemainingMinutes(500, 528)).toBe(28);
    expect(calcRemainingMinutes(600, 528)).toBe(0);
  });
});

describe("toWorkPeriodViews", () => {
  it("gives each period its minutes, an open one up to now", () => {
    expect(
      toWorkPeriodViews(
        [
          { startTime: at("06:00"), endTime: at("10:00") },
          { startTime: at("15:00"), endTime: null },
        ],
        at("16:30"),
      ).map((p) => p.workedMinutes),
    ).toEqual([240, 90]);
  });
});
