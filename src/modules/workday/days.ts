import type { EditAction, EditRecordState } from "./edit-rules";

// The days screen's calendar and buttons, without the server: this runs in the browser.

/** The month ("YYYY-MM") `offset` months from `month`. */
export function shiftMonth(month: string, offset: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const moved = new Date(Date.UTC(year, monthNumber - 1 + offset, 1));
  return `${moved.getUTCFullYear().toString().padStart(4, "0")}-${String(
    moved.getUTCMonth() + 1,
  ).padStart(2, "0")}`;
}

/**
 * A month on a calendar whose weeks start on Sunday: the blank cells before the 1st, and
 * every date of the month ("YYYY-MM-DD") with its weekday (0 = Sunday).
 */
export function monthGrid(month: string): {
  leadingBlanks: number;
  days: { date: string; day: number; weekday: number }[];
} {
  const [year, monthNumber] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const length = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const leadingBlanks = first.getUTCDay();
  const days = Array.from({ length }, (_, index) => ({
    date: `${month}-${String(index + 1).padStart(2, "0")}`,
    day: index + 1,
    weekday: (leadingBlanks + index) % 7,
  }));
  return { leadingBlanks, days };
}

/** The changes that are a button on the day card; editing and deleting sit on each period. */
export type CardAction = Exclude<EditAction, "EDIT_WORK_PERIOD" | "DELETE_WORK_PERIOD">;

/**
 * The day card's buttons, the likeliest first (the first is the main one): finish an
 * open period, add one, enter hours, mark an absence, then the changes that replace the
 * day's periods with one and turning a half day into a work day.
 */
export function cardActions(actions: EditAction[], periodCount: number): CardAction[] {
  const order: CardAction[] =
    periodCount > 0
      ? [
          "SET_END_HOUR",
          "ADD_WORK_PERIOD",
          "MARK_ABSENCE",
          "SET_START_AND_END_HOURS",
          "LOG_HOURS",
          "CONVERT_TO_WORK",
        ]
      : [
          "SET_END_HOUR",
          "SET_START_AND_END_HOURS",
          "LOG_HOURS",
          "ADD_WORK_PERIOD",
          "MARK_ABSENCE",
          "CONVERT_TO_WORK",
        ];
  return order.filter((action) => actions.includes(action));
}

/** The message key of a button's label, which depends on the day (as in the bot's menus). */
export function actionLabelKey(
  action: CardAction,
  state: EditRecordState,
  periodCount: number,
): string {
  switch (action) {
    case "SET_START_AND_END_HOURS":
      return state === "NO_RECORD" || state === "ABSENCE_RECORD"
        ? `SET_START_AND_END_HOURS.${state}`
        : "SET_START_AND_END_HOURS.other";
    case "LOG_HOURS":
      return periodCount > 0 ? "LOG_HOURS.some" : "LOG_HOURS.none";
    case "MARK_ABSENCE":
      return state === "NO_RECORD" ||
        state === "ABSENCE_RECORD" ||
        state === "HALF_DAY_RECORD" ||
        state === "HALF_DAY_OPEN_RECORD"
        ? `MARK_ABSENCE.${state}`
        : "MARK_ABSENCE.other";
    default:
      return action;
  }
}
