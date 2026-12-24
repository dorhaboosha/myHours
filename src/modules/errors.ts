/**
 * The bot's error codes (spec 11), for the rules that can refuse an action. Each one
 * gets a clear Hebrew message in the UI (messages/he.json, from step 5 on).
 */
export type ErrorCode =
  | "USER_SETTINGS_NOT_FOUND"
  | "SETUP_ALREADY_COMPLETED"
  | "DAILY_RECORD_NOT_FOUND"
  | "ACTIVE_RECORD_NOT_FOUND"
  | "DAILY_RECORD_ALREADY_EXISTS"
  | "PREVIOUS_RECORD_STILL_OPEN"
  | "DAILY_RECORD_ALREADY_CLOSED"
  | "DAY_MARKED_AS_ABSENCE"
  | "WORK_PERIOD_LIMIT_REACHED"
  | "INVALID_DATE_FORMAT"
  | "INVALID_TIME_FORMAT"
  | "INVALID_TIME_RANGE"
  | "INVALID_RECORD_TYPE"
  | "VALIDATION_ERROR"
  /** The change does not fit the day as it is now (the bot's CONFLICT): the screen was out of date. */
  | "CONFLICT";

/** What the UI's text for an error needs, as the bot's AppError details. */
export type ErrorDetails = {
  /** PREVIOUS_RECORD_STILL_OPEN: the open day, "YYYY-MM-DD". */
  openDate?: string;
  /** DAY_MARKED_AS_ABSENCE: the day's type. */
  recordType?: string;
  /** WORK_PERIOD_LIMIT_REACHED: the most periods a day can hold. */
  max?: number;
  /** DAILY_RECORD_ALREADY_CLOSED: whether "start" could still open another period. */
  canStartAnotherPeriod?: boolean;
  /** INVALID_TIME_RANGE for an overlap: the period it overlaps (1-based) and its times. */
  overlapsPeriod?: number;
  overlapsRange?: string;
};

/** A rule refused the action. The message is for logs; the UI shows the code's text. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: ErrorDetails = {},
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function isAppError(error: unknown, code?: ErrorCode): error is AppError {
  return error instanceof AppError && (code === undefined || error.code === code);
}
