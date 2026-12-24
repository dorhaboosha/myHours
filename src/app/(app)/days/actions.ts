"use server";

import { refresh } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { formatDecimalDays, ltrIsolate } from "@/lib/format";
import { requireUser } from "@/modules/auth/current-user";
import { isAppError, type AppError } from "@/modules/errors";
import {
  addWorkPeriod,
  deleteWorkPeriod,
  editWorkPeriod,
  logHours,
  markAbsence,
  setEndHour,
  setStartAndEndHours,
  type EditResult,
  type LeaveAdjustment,
} from "@/modules/workday/edit-day";
import { ABSENCE_TYPES } from "@/modules/workday/record-type";

const date = z.string();
const time = z.string();

/** One change to a day, as the day card sends it (spec 8). */
const editDayInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("SET_END_HOUR"), date, end: time }),
  z.object({ action: z.literal("SET_START_AND_END_HOURS"), date, start: time, end: time }),
  z.object({ action: z.literal("CONVERT_TO_WORK"), date, start: time, end: time }),
  z.object({ action: z.literal("LOG_HOURS"), date, start: time, end: time }),
  z.object({ action: z.literal("ADD_WORK_PERIOD"), date, start: time, end: time }),
  z.object({
    action: z.literal("EDIT_WORK_PERIOD"),
    date,
    periodId: z.string(),
    start: time,
    end: time,
  }),
  z.object({ action: z.literal("DELETE_WORK_PERIOD"), date, periodId: z.string() }),
  z.object({
    action: z.literal("MARK_ABSENCE"),
    date,
    type: z.enum(ABSENCE_TYPES),
    portion: z.enum(["FULL", "HALF"]).optional(),
  }),
]);

export type EditDayInput = z.infer<typeof editDayInput>;

export type EditDayResult =
  | { ok: true; title: string; lines: string[] }
  /** `fieldError` belongs to the times; `conflict` means the day changed elsewhere. */
  | { ok: false; fieldError?: string; message?: string; conflict?: boolean };

/** Saves one change to a day, then refreshes the screen, also after a refusal. */
export async function editDayAction(input: EditDayInput): Promise<EditDayResult> {
  const user = await requireUser();
  const t = await getTranslations("days");
  const parsed = editDayInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: t("errors.generic") };

  try {
    const result = await apply(user.key, parsed.data);
    return { ok: true, ...(await savedMessage(parsed.data, result)) };
  } catch (error) {
    if (!isAppError(error)) throw error;
    return refusal(error);
  } finally {
    refresh();
  }
}

function apply(memberKey: string, input: EditDayInput): Promise<EditResult> {
  switch (input.action) {
    case "SET_END_HOUR":
      return setEndHour(memberKey, input.date, input.end);
    case "SET_START_AND_END_HOURS":
    case "CONVERT_TO_WORK":
      return setStartAndEndHours(memberKey, input.date, input.start, input.end, input.action);
    case "LOG_HOURS":
      return logHours(memberKey, input.date, input.start, input.end);
    case "ADD_WORK_PERIOD":
      return addWorkPeriod(memberKey, input.date, input.start, input.end);
    case "EDIT_WORK_PERIOD":
      return editWorkPeriod(memberKey, input.date, input.periodId, input.start, input.end);
    case "DELETE_WORK_PERIOD":
      return deleteWorkPeriod(memberKey, input.date, input.periodId);
    case "MARK_ABSENCE":
      return markAbsence(memberKey, input.date, input.type, input.portion);
  }
}

/** The message after saving: what was done, and how the leave balances moved (spec 8.1). */
async function savedMessage(input: EditDayInput, result: EditResult) {
  const t = await getTranslations("days");
  const line = (key: "refund" | "debit", adjustment: LeaveAdjustment) =>
    t(`saved.${key}`, {
      field: t(`leaveFields.${adjustment.field}`),
      days: formatDecimalDays(adjustment.days),
      balance: ltrIsolate(formatDecimalDays(adjustment.balance)),
    });
  const title = result.dayDeleted
    ? t("saved.dayDeleted")
    : input.action === "DELETE_WORK_PERIOD"
      ? t("saved.periodDeleted")
      : t("saved.saved");
  const lines = [
    ...(result.refund ? [line("refund", result.refund)] : []),
    ...(result.debit ? [line("debit", result.debit)] : []),
  ];
  return { title, lines };
}

async function refusal(error: AppError): Promise<EditDayResult> {
  const t = await getTranslations("days.errors");
  const { details } = error;
  switch (error.code) {
    case "INVALID_TIME_RANGE":
      return {
        ok: false,
        fieldError:
          details.overlapsPeriod !== undefined
            ? t("overlap", {
                number: details.overlapsPeriod,
                range: ltrIsolate(details.overlapsRange ?? ""),
              })
            : t("endBeforeStart"),
      };
    case "INVALID_TIME_FORMAT":
      return { ok: false, fieldError: t("timeFormat") };
    case "WORK_PERIOD_LIMIT_REACHED":
      return { ok: false, message: t("periodLimit", { max: details.max ?? 0 }) };
    case "VALIDATION_ERROR":
      return { ok: false, message: t("portionRequired") };
    case "CONFLICT":
      return { ok: false, message: t("conflict"), conflict: true };
    case "USER_SETTINGS_NOT_FOUND":
      return { ok: false, message: t("noSettings") };
    default:
      return { ok: false, message: t("generic") };
  }
}
