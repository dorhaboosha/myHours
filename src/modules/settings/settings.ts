import "server-only";
import { Prisma, type WorkSettings } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/modules/errors";
import { initialAccrual } from "@/modules/leave/accrual";
import type { SettingsUpdate, SetupValues } from "./validate";

// The member's work settings (spec 5), as the bot's SettingsService: created once by the
// first-time setup, then changed one field at a time.

/** The settings, or null before the first-time setup. */
export function getSettings(memberKey: string): Promise<WorkSettings | null> {
  return prisma.workSettings.findUnique({ where: { memberKey } });
}

/** The settings; throws USER_SETTINGS_NOT_FOUND before the first-time setup. */
export async function getSettingsOrThrow(memberKey: string): Promise<WorkSettings> {
  const settings = await getSettings(memberKey);
  if (!settings) {
    throw new AppError("USER_SETTINGS_NOT_FOUND", `No settings for "${memberKey}" yet.`);
  }
  return settings;
}

/**
 * The first-time setup (spec 5.2, the bot's /setup). The accrual starts now: the current
 * month counts as applied, so the first days are added on the 1st of next month. Throws
 * SETUP_ALREADY_COMPLETED when there are settings already, also when two setups race.
 */
export async function createSettings(
  memberKey: string,
  values: SetupValues,
  now: Date = new Date(),
): Promise<WorkSettings> {
  try {
    return await prisma.workSettings.create({
      data: { memberKey, ...values, ...initialAccrual(values.timeZone, now) },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError("SETUP_ALREADY_COMPLETED", `"${memberKey}" already has settings.`);
    }
    throw error;
  }
}

/**
 * Changes one field (spec 5.3, the bot's /settings_edit). A balance is overwritten as is:
 * the accrual bookkeeping stays, so the monthly days keep coming on top of it (spec 9).
 * Throws USER_SETTINGS_NOT_FOUND before the first-time setup.
 */
export async function updateSetting(
  memberKey: string,
  update: SettingsUpdate,
): Promise<WorkSettings> {
  try {
    return await prisma.workSettings.update({
      where: { memberKey },
      data: { [update.field]: update.value },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new AppError("USER_SETTINGS_NOT_FOUND", `No settings for "${memberKey}" yet.`);
    }
    throw error;
  }
}
