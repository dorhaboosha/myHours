"use server";

import { refresh } from "next/cache";
import { getTranslations } from "next-intl/server";
import { formatLongDate } from "@/lib/format";
import { requireUser } from "@/modules/auth/current-user";
import { isAppError, type AppError } from "@/modules/errors";
import { endWorkday, startWorkday } from "@/modules/workday/workday";

export type WorkdayActionResult = { ok: true } | { ok: false; message: string };

/** "Start" on the today screen (spec 6.2, the bot's /start). */
export async function startWorkAction(): Promise<WorkdayActionResult> {
  const user = await requireUser();
  return run(() => startWorkday(user.key));
}

/** "Stop" on the today screen (spec 6.3, the bot's /end). */
export async function stopWorkAction(): Promise<WorkdayActionResult> {
  const user = await requireUser();
  return run(() => endWorkday(user.key));
}

/**
 * Runs the change and refreshes the screen, also after a refusal: a refusal means the
 * screen was out of date (another device, a double tap, midnight), and the refresh shows
 * what is true now, next to the reason (spec 11).
 */
async function run(change: () => Promise<void>): Promise<WorkdayActionResult> {
  try {
    await change();
    return { ok: true };
  } catch (error) {
    if (!isAppError(error)) throw error;
    return { ok: false, message: await errorMessage(error) };
  } finally {
    refresh();
  }
}

async function errorMessage(error: AppError): Promise<string> {
  const t = await getTranslations("today.errors");
  const { details } = error;
  switch (error.code) {
    case "PREVIOUS_RECORD_STILL_OPEN":
      return t("previousDayOpen", {
        date: details.openDate ? formatLongDate(details.openDate) : "",
      });
    case "DAY_MARKED_AS_ABSENCE": {
      const tTypes = await getTranslations("recordTypes");
      return t("fullDayAbsence", { type: tTypes(details.recordType ?? "VACATION") });
    }
    case "WORK_PERIOD_LIMIT_REACHED":
      return t("periodLimit", { max: details.max ?? 0 });
    case "DAILY_RECORD_ALREADY_CLOSED":
      return t(details.canStartAnotherPeriod ? "alreadyStopped" : "alreadyStoppedNoMorePeriods");
    case "DAILY_RECORD_ALREADY_EXISTS":
      return t("alreadyStarted");
    case "ACTIVE_RECORD_NOT_FOUND":
      return t("nothingOpen");
    case "USER_SETTINGS_NOT_FOUND":
      return t("noSettings");
    default:
      return t("generic");
  }
}
