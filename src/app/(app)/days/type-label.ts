"use client";

import { useTranslations } from "next-intl";
import type { DayView } from "@/modules/workday/edit-day";

/** The label of a day's type: "יום עבודה", "יום חופש", "חצי יום חופש", … */
export function useTypeLabel() {
  const t = useTranslations();
  return (record: NonNullable<DayView["record"]>) =>
    record.recordType === "WORK"
      ? t("days.card.workDay")
      : record.absencePortion === "HALF" && t.has(`halfDayTypes.${record.recordType}`)
        ? t(`halfDayTypes.${record.recordType}`)
        : t(`recordTypes.${record.recordType}`);
}
