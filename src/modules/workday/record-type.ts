import type { AbsencePortion, DailyRecordType, LeaveBalanceField } from "@/generated/prisma/enums";

/** Every record type except WORK: an absence or a paid day off. */
export type AbsenceRecordType = Exclude<DailyRecordType, "WORK">;

/** The absence types, in the order the bot lists them. */
export const ABSENCE_TYPES: readonly AbsenceRecordType[] = [
  "SICK",
  "VACATION",
  "HOLIDAY",
  "HOLIDAY_EVE",
  "UNPAID_ABSENCE",
  "ELECTION",
];

/** True for an absence or paid day off (anything but WORK). */
export function isAbsenceRecordType(recordType: DailyRecordType): recordType is AbsenceRecordType {
  return recordType !== "WORK";
}

/**
 * True for the types where the user chooses a full or a half day (VACATION, SICK).
 * HOLIDAY_EVE asks instead what was done with the other half (spec 8.2).
 */
export function requiresPortionChoice(recordType: AbsenceRecordType): boolean {
  return recordType === "VACATION" || recordType === "SICK";
}

/** What marking an absence of a type and portion credits and debits. */
export type AbsenceTerms = {
  /** The portion saved: FULL for the types that can't be split. */
  portion: AbsencePortion;
  /** Minutes credited toward the day's required time. */
  creditedMinutes: number;
  /** The leave balance debited, if any. */
  debitField: LeaveBalanceField | null;
  /** Leave days debited; null when debitField is null. */
  debitDays: number | null;
  /** Whether work hours can be logged on the same day. */
  allowsWorkHours: boolean;
};

/**
 * How an absence is credited and debited, as in the bot. Half a day is
 * floor(required minutes / 2).
 *
 * | Type           | Portion | Credited | Debit        | Work hours |
 * |----------------|---------|----------|--------------|------------|
 * | HOLIDAY        | FULL*   | full     | —            | no         |
 * | ELECTION       | FULL*   | full     | —            | no         |
 * | UNPAID_ABSENCE | FULL*   | 0        | —            | no         |
 * | VACATION       | FULL    | full     | 1 vacation   | no         |
 * | VACATION       | HALF    | half     | 0.5 vacation | yes        |
 * | SICK           | FULL    | full     | 1 sick       | no         |
 * | SICK           | HALF    | half     | 0.5 sick     | yes        |
 * | HOLIDAY_EVE    | FULL    | full     | 0.5 vacation | no         |
 * | HOLIDAY_EVE    | HALF    | half     | —            | yes        |
 *
 * (*) The requested portion is ignored and saved as FULL.
 * On HOLIDAY_EVE the company pays one half; FULL means the other half was taken as
 * vacation, HALF that it was worked.
 */
export function resolveAbsenceTerms(
  recordType: AbsenceRecordType,
  portion: AbsencePortion,
  dailyRequiredMinutes: number,
): AbsenceTerms {
  const fullDay = dailyRequiredMinutes;
  const halfDay = Math.floor(dailyRequiredMinutes / 2);
  const isHalf = portion === "HALF";

  switch (recordType) {
    case "HOLIDAY":
    case "ELECTION":
      return {
        portion: "FULL",
        creditedMinutes: fullDay,
        debitField: null,
        debitDays: null,
        allowsWorkHours: false,
      };

    case "UNPAID_ABSENCE":
      return {
        portion: "FULL",
        creditedMinutes: 0,
        debitField: null,
        debitDays: null,
        allowsWorkHours: false,
      };

    case "VACATION":
    case "SICK":
      return {
        portion,
        creditedMinutes: isHalf ? halfDay : fullDay,
        debitField: recordType,
        debitDays: isHalf ? 0.5 : 1,
        allowsWorkHours: isHalf,
      };

    case "HOLIDAY_EVE":
      return isHalf
        ? {
            portion,
            creditedMinutes: halfDay,
            debitField: null,
            debitDays: null,
            allowsWorkHours: true,
          }
        : {
            portion,
            creditedMinutes: fullDay,
            debitField: "VACATION",
            debitDays: 0.5,
            allowsWorkHours: false,
          };
  }
}

/** Whether work hours can be logged on a day: always on WORK, and on a half-day absence. */
export function canLogHours(record: {
  recordType: DailyRecordType;
  absencePortion?: AbsencePortion | null;
}): boolean {
  return record.recordType === "WORK" || record.absencePortion === "HALF";
}
