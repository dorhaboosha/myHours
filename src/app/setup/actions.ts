"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { requireUser } from "@/modules/auth/current-user";
import { isAppError } from "@/modules/errors";
import { createSettings } from "@/modules/settings/settings";
import { validateSetup, type SetupInput } from "@/modules/settings/validate";

/** Saved, or a message for each field that can't be saved, or one for the whole form. */
export type SetupActionResult =
  | { ok: true }
  | { ok: false; fieldErrors: Partial<Record<keyof SetupInput, string>> }
  | { ok: false; message: string };

const setupShape = z.object({
  dailyHours: z.string(),
  workdays: z.array(z.number()),
  timeZone: z.string(),
  vacationAccrualRate: z.string(),
  sickAccrualRate: z.string(),
});

/**
 * Saves the first-time setup (spec 5.2); the form then goes to "today". Checks the session
 * first: it is reachable by direct POST, not only from the form. Settings that already
 * exist are never overwritten; the form just moves on, as the screen would have anyway.
 */
export async function setupAction(input: unknown): Promise<SetupActionResult> {
  const user = await requireUser();
  const t = await getTranslations("settingsErrors");
  const shape = setupShape.safeParse(input);
  if (!shape.success) return { ok: false, message: t("generic") };

  const result = validateSetup(shape.data);
  if (!result.ok) {
    const fieldErrors: Partial<Record<keyof SetupInput, string>> = {};
    for (const [field, error] of Object.entries(result.errors)) {
      fieldErrors[field as keyof SetupInput] = t(error);
    }
    return { ok: false, fieldErrors };
  }

  try {
    await createSettings(user.key, result.values);
  } catch (error) {
    if (!isAppError(error, "SETUP_ALREADY_COMPLETED")) throw error;
  }
  return { ok: true };
}
