import { describe, expect, it } from "vitest";
import { availableActions } from "./edit-rules";
import { actionLabelKey, cardActions, monthGrid, shiftMonth } from "./days";

describe("shiftMonth", () => {
  it.each([
    ["2026-12", 1, "2027-01"],
    ["2026-12", -1, "2026-11"],
    ["2027-01", -1, "2026-12"],
    ["2026-03", 0, "2026-03"],
  ])("%s %+d → %s", (month, offset, expected) => {
    expect(shiftMonth(month, offset)).toBe(expected);
  });
});

describe("monthGrid", () => {
  it("starts December 2026 on its Tuesday, after two blanks", () => {
    const grid = monthGrid("2026-12");
    expect(grid.leadingBlanks).toBe(2);
    expect(grid.days).toHaveLength(31);
    expect(grid.days[0]).toEqual({ date: "2026-12-01", day: 1, weekday: 2 });
    expect(grid.days[30]).toEqual({ date: "2026-12-31", day: 31, weekday: 4 });
  });

  it("knows a leap February", () => {
    expect(monthGrid("2028-02").days).toHaveLength(29);
    expect(monthGrid("2027-02").days).toHaveLength(28);
  });

  it("has no blanks for a month that starts on a Sunday", () => {
    // 1 November 2026 is a Sunday.
    expect(monthGrid("2026-11").leadingBlanks).toBe(0);
  });
});

describe("cardActions", () => {
  it("puts adding a period first on a closed work day, and the whole day as one last", () => {
    expect(cardActions(availableActions("CLOSED_WORK_RECORD", 2), 2)).toEqual([
      "ADD_WORK_PERIOD",
      "MARK_ABSENCE",
      "SET_START_AND_END_HOURS",
    ]);
  });

  it("drops adding a period once the day has the most periods", () => {
    expect(cardActions(availableActions("CLOSED_WORK_RECORD", 4), 4)).toEqual([
      "MARK_ABSENCE",
      "SET_START_AND_END_HOURS",
    ]);
  });

  it("puts the end hour first on an open day", () => {
    expect(cardActions(availableActions("OPEN_WORK_RECORD", 1), 1)).toEqual([
      "SET_END_HOUR",
      "MARK_ABSENCE",
      "SET_START_AND_END_HOURS",
    ]);
  });

  it("puts entering hours first on an empty date", () => {
    expect(cardActions(availableActions("NO_RECORD", 0), 0)).toEqual([
      "SET_START_AND_END_HOURS",
      "MARK_ABSENCE",
    ]);
  });

  it("puts logging hours first on a half day without hours", () => {
    expect(cardActions(availableActions("HALF_DAY_RECORD", 0), 0)).toEqual([
      "LOG_HOURS",
      "MARK_ABSENCE",
      "CONVERT_TO_WORK",
    ]);
  });

  it("never lists editing or deleting a period", () => {
    const actions = cardActions(availableActions("HALF_DAY_RECORD", 2), 2);
    expect(actions).not.toContain("EDIT_WORK_PERIOD");
    expect(actions).not.toContain("DELETE_WORK_PERIOD");
  });
});

describe("actionLabelKey", () => {
  it.each([
    ["SET_START_AND_END_HOURS", "NO_RECORD", 0, "SET_START_AND_END_HOURS.NO_RECORD"],
    ["SET_START_AND_END_HOURS", "CLOSED_WORK_RECORD", 2, "SET_START_AND_END_HOURS.other"],
    ["SET_START_AND_END_HOURS", "ABSENCE_RECORD", 0, "SET_START_AND_END_HOURS.ABSENCE_RECORD"],
    ["LOG_HOURS", "HALF_DAY_RECORD", 0, "LOG_HOURS.none"],
    ["LOG_HOURS", "HALF_DAY_RECORD", 1, "LOG_HOURS.some"],
    ["MARK_ABSENCE", "OPEN_WORK_RECORD", 1, "MARK_ABSENCE.other"],
    ["MARK_ABSENCE", "HALF_DAY_RECORD", 1, "MARK_ABSENCE.HALF_DAY_RECORD"],
    ["ADD_WORK_PERIOD", "CLOSED_WORK_RECORD", 1, "ADD_WORK_PERIOD"],
  ] as const)("%s on %s with %d → %s", (action, state, count, expected) => {
    expect(actionLabelKey(action, state, count)).toBe(expected);
  });
});
