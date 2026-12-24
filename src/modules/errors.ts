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
  | "VALIDATION_ERROR";

/** A rule refused the action. The message is for logs; the UI shows the code's text. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function isAppError(error: unknown, code?: ErrorCode): error is AppError {
  return error instanceof AppError && (code === undefined || error.code === code);
}
