import "server-only";
import type { WorkSettings } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getSettingsOrThrow } from "@/modules/settings/settings";
import { computeLeaveAccrualCatchUp } from "./accrual";

// The leave balances with the monthly accrual caught up (spec 9), as the bot's
// LeaveBalanceService. There is no scheduled job: whatever shows or debits a balance
// catches it up first.

/** Bounded, as in the bot: five writers in a row losing the race is already extreme. */
const MAX_ACCRUAL_ATTEMPTS = 5;

/**
 * Adds the days owed since the accrual was last applied, and returns the settings after
 * it. No write when nothing is owed. The write happens only if the accrual bookkeeping
 * is still what was read, so two requests at once never add the same month twice; the
 * one that loses reads again and adds whatever is still owed.
 */
export async function applyPendingLeaveAccrual(
  memberKey: string,
  now: Date = new Date(),
): Promise<WorkSettings> {
  let settings = await getSettingsOrThrow(memberKey);

  for (let attempt = 0; attempt < MAX_ACCRUAL_ATTEMPTS; attempt++) {
    const catchUp = computeLeaveAccrualCatchUp(settings, now);
    if (!catchUp.changed) return settings;

    const { count } = await prisma.workSettings.updateMany({
      where: {
        memberKey,
        accrualAnchorAt: settings.accrualAnchorAt,
        accrualAppliedThrough: settings.accrualAppliedThrough,
      },
      data: {
        vacationBalance: { increment: catchUp.vacationDelta },
        sickBalance: { increment: catchUp.sickDelta },
        accrualAnchorAt: catchUp.accrualAnchorAt,
        accrualAppliedThrough: catchUp.accrualAppliedThrough,
      },
    });
    settings = await getSettingsOrThrow(memberKey);
    if (count === 1) return settings;
  }

  // Lost the race every time: the latest read, rather than trying forever.
  return settings;
}
