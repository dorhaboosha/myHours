import { describe, expect, it } from "vitest";
import { availableActions, isAllowed, resolveState } from "./edit-rules";

const t = new Date("2026-12-20T06:00:00Z");

describe("resolveState", () => {
  it.each([
    ["no record", null, "NO_RECORD"],
    [
      "an open work day",
      { recordType: "WORK", absencePortion: null, startTime: t, endTime: null },
      "OPEN_WORK_RECORD",
    ],
    [
      "a closed work day",
      { recordType: "WORK", absencePortion: null, startTime: t, endTime: t },
      "CLOSED_WORK_RECORD",
    ],
    [
      "a full-day absence",
      { recordType: "SICK", absencePortion: "FULL", startTime: null, endTime: null },
      "ABSENCE_RECORD",
    ],
    [
      "a half day without hours",
      { recordType: "VACATION", absencePortion: "HALF", startTime: null, endTime: null },
      "HALF_DAY_RECORD",
    ],
    [
      "a half day with hours",
      { recordType: "VACATION", absencePortion: "HALF", startTime: t, endTime: t },
      "HALF_DAY_RECORD",
    ],
    [
      "a half day with an open period",
      { recordType: "HOLIDAY_EVE", absencePortion: "HALF", startTime: t, endTime: null },
      "HALF_DAY_OPEN_RECORD",
    ],
  ] as const)("%s → %s", (_, record, state) => {
    expect(resolveState(record)).toBe(state);
  });
});

describe("availableActions", () => {
  it("offers no period changes on a day without periods", () => {
    expect(availableActions("HALF_DAY_RECORD", 0)).toEqual([
      "LOG_HOURS",
      "MARK_ABSENCE",
      "CONVERT_TO_WORK",
    ]);
  });

  it("offers no adding once the day has 4 periods", () => {
    expect(availableActions("CLOSED_WORK_RECORD", 4)).toEqual([
      "SET_START_AND_END_HOURS",
      "EDIT_WORK_PERIOD",
      "DELETE_WORK_PERIOD",
      "MARK_ABSENCE",
    ]);
  });

  it("offers no period changes while a period is open", () => {
    expect(availableActions("OPEN_WORK_RECORD", 2)).toEqual([
      "SET_END_HOUR",
      "SET_START_AND_END_HOURS",
      "MARK_ABSENCE",
    ]);
    expect(availableActions("HALF_DAY_OPEN_RECORD", 1)).toEqual([
      "SET_END_HOUR",
      "LOG_HOURS",
      "MARK_ABSENCE",
      "CONVERT_TO_WORK",
    ]);
  });
});

describe("isAllowed", () => {
  it("allows marking an absence in every state", () => {
    for (const state of [
      "NO_RECORD",
      "OPEN_WORK_RECORD",
      "CLOSED_WORK_RECORD",
      "ABSENCE_RECORD",
      "HALF_DAY_RECORD",
      "HALF_DAY_OPEN_RECORD",
    ] as const) {
      expect(isAllowed(state, "MARK_ABSENCE"), state).toBe(true);
    }
  });

  it("allows setting an end only on an open day", () => {
    expect(isAllowed("NO_RECORD", "SET_END_HOUR")).toBe(false);
    expect(isAllowed("CLOSED_WORK_RECORD", "SET_END_HOUR")).toBe(false);
    expect(isAllowed("OPEN_WORK_RECORD", "SET_END_HOUR")).toBe(true);
  });

  it("turns a half day into a work day only through CONVERT_TO_WORK", () => {
    expect(isAllowed("HALF_DAY_RECORD", "SET_START_AND_END_HOURS")).toBe(false);
    expect(isAllowed("HALF_DAY_RECORD", "CONVERT_TO_WORK")).toBe(true);
    expect(isAllowed("CLOSED_WORK_RECORD", "CONVERT_TO_WORK")).toBe(false);
  });
});
