// Which changes a day allows (spec 8.1), as the bot's EditWorkdayService and its /edit
// menu. Pure: the day card shows the same buttons the server accepts.

import { appConfig } from "@/config/app.config";
import type { AbsencePortion, DailyRecordType } from "@/generated/prisma/enums";

/** The six states of a date, as in the bot. */
export type EditRecordState =
  | "NO_RECORD"
  | "OPEN_WORK_RECORD"
  | "CLOSED_WORK_RECORD"
  | "ABSENCE_RECORD"
  | "HALF_DAY_RECORD"
  | "HALF_DAY_OPEN_RECORD";

/** The eight changes, as in the bot (its CANCEL is closing the dialog here). */
export type EditAction =
  | "SET_END_HOUR"
  | "SET_START_AND_END_HOURS"
  | "LOG_HOURS"
  | "ADD_WORK_PERIOD"
  | "EDIT_WORK_PERIOD"
  | "DELETE_WORK_PERIOD"
  | "MARK_ABSENCE"
  /** On a half day: replaces it with a regular work day, as SET_START_AND_END_HOURS. */
  | "CONVERT_TO_WORK";

type StateRecord = {
  recordType: DailyRecordType;
  absencePortion: AbsencePortion | null;
  startTime: Date | null;
  endTime: Date | null;
};

/** The state of a date from its record (null: nothing recorded). */
export function resolveState(record: StateRecord | null): EditRecordState {
  if (record === null) return "NO_RECORD";
  if (record.absencePortion === "HALF") {
    return record.startTime !== null && record.endTime === null
      ? "HALF_DAY_OPEN_RECORD"
      : "HALF_DAY_RECORD";
  }
  if (record.recordType === "WORK") {
    return record.endTime === null ? "OPEN_WORK_RECORD" : "CLOSED_WORK_RECORD";
  }
  return "ABSENCE_RECORD";
}

// What each state allows, in the order the bot's menu lists it. Periods are added, edited
// or deleted one at a time only while none is open: an open day is closed with
// SET_END_HOUR first.
const ALLOWED: Record<EditRecordState, readonly EditAction[]> = {
  NO_RECORD: ["SET_START_AND_END_HOURS", "MARK_ABSENCE"],
  OPEN_WORK_RECORD: ["SET_END_HOUR", "SET_START_AND_END_HOURS", "MARK_ABSENCE"],
  CLOSED_WORK_RECORD: [
    "SET_START_AND_END_HOURS",
    "ADD_WORK_PERIOD",
    "EDIT_WORK_PERIOD",
    "DELETE_WORK_PERIOD",
    "MARK_ABSENCE",
  ],
  ABSENCE_RECORD: ["SET_START_AND_END_HOURS", "MARK_ABSENCE"],
  HALF_DAY_RECORD: [
    "LOG_HOURS",
    "ADD_WORK_PERIOD",
    "EDIT_WORK_PERIOD",
    "DELETE_WORK_PERIOD",
    "MARK_ABSENCE",
    "CONVERT_TO_WORK",
  ],
  HALF_DAY_OPEN_RECORD: ["SET_END_HOUR", "LOG_HOURS", "MARK_ABSENCE", "CONVERT_TO_WORK"],
};

const PERIOD_ACTIONS: readonly EditAction[] = [
  "ADD_WORK_PERIOD",
  "EDIT_WORK_PERIOD",
  "DELETE_WORK_PERIOD",
];

/**
 * The changes a date allows now: its state's, without the period actions while it has no
 * periods (the first comes from setting or logging hours), and without adding a period
 * once it has 4.
 */
export function availableActions(
  state: EditRecordState,
  periodCount: number,
  maxPeriods: number = appConfig.limits.maxWorkPeriodsPerDay,
): EditAction[] {
  return ALLOWED[state].filter((action) => {
    if (PERIOD_ACTIONS.includes(action) && periodCount === 0) return false;
    if (action === "ADD_WORK_PERIOD" && periodCount >= maxPeriods) return false;
    return true;
  });
}

/** Whether the state allows the action at all (whatever the number of periods). */
export function isAllowed(state: EditRecordState, action: EditAction): boolean {
  return ALLOWED[state].includes(action);
}
