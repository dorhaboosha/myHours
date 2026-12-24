"use server";

import { refresh } from "next/cache";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/modules/auth/current-user";
import { isAppError } from "@/modules/errors";
import { updateSetting } from "@/modules/settings/settings";
import {
  SETTINGS_FIELDS,
  validateSettingsField,
  type SettingsField,
} from "@/modules/settings/validate";

export type SettingActionResult = { ok: true } | { ok: false; fieldError: string };

/**
 * Changes one setting (spec 5.3, the bot's /settings_edit), with the bot's checks. It
 * checks the session first: it is reachable by direct POST, not only from the screen.
 * Workdays come as a list of day numbers; every other field as the text typed.
 */
export async function updateSettingAction(
  field: unknown,
  value: unknown,
): Promise<SettingActionResult> {
  const user = await requireUser();
  const t = await getTranslations("settingsErrors");
  if (!SETTINGS_FIELDS.includes(field as SettingsField)) {
    return { ok: false, fieldError: t("generic") };
  }

  const result = validateSettingsField(field as SettingsField, value);
  if (!result.ok) return { ok: false, fieldError: t(result.error) };

  try {
    await updateSetting(user.key, result.update);
  } catch (error) {
    if (isAppError(error, "USER_SETTINGS_NOT_FOUND")) {
      return { ok: false, fieldError: t("notFound") };
    }
    throw error;
  }
  refresh();
  return { ok: true };
}
