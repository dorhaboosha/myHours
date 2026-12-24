"use client";

import {
  Box,
  Button,
  Heading,
  HStack,
  IconButton,
  SimpleGrid,
  Stack,
  Text,
} from "@chakra-ui/react";
import { Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useCanSave } from "@/components/connection/connection-state";
import { formatClockTime, minutesBetween } from "@/lib/clock";
import {
  formatBalance,
  formatDecimalDays,
  formatLongDate,
  formatMinutesAsDuration,
} from "@/lib/format";
import { actionLabelKey, cardActions, type CardAction } from "@/modules/workday/days";
import type { DayPeriod, DayView } from "@/modules/workday/edit-day";
import { useNow } from "../use-now";
import { EditDayDialog, type DialogMode } from "./edit-day-dialog";
import { useTypeLabel } from "./type-label";

/**
 * One date (spec 7, the bot's /record): its type, its periods, what was worked against
 * what it requires, and a button for every change it allows (spec 8, the bot's /edit).
 * An open period counts up every minute.
 */
export function DayCard({ day, serverNow }: { day: DayView; serverNow: Date }) {
  const t = useTranslations();
  const typeLabel = useTypeLabel();
  const now = useNow(serverNow);
  const canSave = useCanSave();
  const headingId = useId();
  const [dialog, setDialog] = useState<DialogMode | null>(null);

  const { record, periods } = day;
  const time = (moment: Date) => formatClockTime(moment, day.timeZone);
  const range = (period: DayPeriod) =>
    `${time(period.startTime)}–${period.endTime ? time(period.endTime) : ""}`;
  const canEdit = day.actions.includes("EDIT_WORK_PERIOD");
  const canDelete = day.actions.includes("DELETE_WORK_PERIOD");
  const buttons = cardActions(day.actions, periods.length);

  const worked = periods.reduce(
    (total, period) => total + minutesBetween(period.startTime, period.endTime ?? now),
    0,
  );
  const balance = worked + (record?.creditedMinutes ?? 0) - day.requiredMinutes;
  const open = periods.some((period) => period.endTime === null);

  function openAction(action: CardAction) {
    switch (action) {
      case "SET_END_HOUR": {
        const openPeriod = periods.find((period) => period.endTime === null);
        if (openPeriod) setDialog({ kind: "end", openPeriod });
        return;
      }
      case "MARK_ABSENCE":
        setDialog({ kind: "absence" });
        return;
      default:
        setDialog({ kind: "times", action });
    }
  }

  return (
    <Box
      as="section"
      aria-labelledby={headingId}
      borderWidth="1px"
      borderRadius="2xl"
      px="3.5"
      py="3"
    >
      <Stack gap="3">
        <HStack justify="space-between" align="baseline" gap="2" flexWrap="wrap">
          <Heading as="h2" id={headingId} size="lg" fontWeight="extrabold">
            {formatLongDate(day.date)}
          </Heading>
          <Text fontSize="sm" color="fg.muted">
            {record
              ? open && record.recordType === "WORK"
                ? t("days.card.openWorkDay")
                : typeLabel(record)
              : t("days.card.noRecordLabel")}
          </Text>
        </HStack>

        {!record && <Text>{t("days.card.noRecord")}</Text>}

        {record && periods.length === 0 && record.absencePortion === "HALF" && (
          <Text color="fg.muted">{t("days.card.noHours")}</Text>
        )}

        {periods.length > 0 && (
          <Box as="ul" listStyleType="none" aria-label={t("days.card.periods")}>
            {periods.map((period, index) => {
              const number = index + 1;
              const closed = period.endTime !== null;
              return (
                <HStack
                  as="li"
                  key={period.id}
                  gap="1"
                  minH="11"
                  borderTopWidth={index === 0 ? "0" : "1px"}
                  borderColor="border.muted"
                >
                  <HStack gap="2" flex="1" fontSize="md">
                    <Text as="span" color="fg.muted">
                      {t("days.card.period", { number })}
                    </Text>
                    {closed ? (
                      <Text as="span" dir="ltr">
                        {range(period)}
                      </Text>
                    ) : (
                      <>
                        <Text as="span" dir="ltr">
                          {time(period.startTime)}
                        </Text>
                        <Text as="span">– {t("days.card.now")}</Text>
                        <Box
                          as="span"
                          w="2"
                          h="2"
                          borderRadius="full"
                          bg="brand"
                          role="img"
                          aria-label={t("days.card.open")}
                        />
                      </>
                    )}
                  </HStack>
                  <Text as="span" dir="ltr" fontWeight="bold" marginInlineEnd="1">
                    {formatMinutesAsDuration(
                      minutesBetween(period.startTime, period.endTime ?? now),
                    )}
                  </Text>
                  {closed && canEdit && (
                    <IconButton
                      variant="ghost"
                      size="lg"
                      color="fg.muted"
                      disabled={!canSave}
                      aria-label={t("days.actions.editPeriod", { number })}
                      onClick={() =>
                        setDialog({ kind: "times", action: "EDIT_WORK_PERIOD", period })
                      }
                    >
                      <Pencil aria-hidden />
                    </IconButton>
                  )}
                  {closed && canDelete && (
                    <IconButton
                      variant="ghost"
                      size="lg"
                      color="fg.muted"
                      disabled={!canSave}
                      aria-label={t("days.actions.deletePeriod", { number })}
                      onClick={() =>
                        setDialog({
                          kind: "delete",
                          period,
                          number,
                          range: range(period),
                          last: periods.length === 1,
                        })
                      }
                    >
                      <Trash2 aria-hidden />
                    </IconButton>
                  )}
                </HStack>
              );
            })}
          </Box>
        )}

        {record && (
          <SimpleGrid columns={3} gap="2">
            {[
              { label: t("days.card.tiles.worked"), value: formatMinutesAsDuration(worked) },
              {
                label: t("days.card.tiles.required"),
                value: formatMinutesAsDuration(day.requiredMinutes),
              },
              { label: t("days.card.tiles.balance"), value: formatBalance(balance) },
            ].map((tile) => (
              <Stack key={tile.label} gap="0" bg="brandTint" borderRadius="xl" px="2.5" py="2">
                <Text fontSize="sm" color="fg.muted">
                  {tile.label}
                </Text>
                <Text dir="ltr" textAlign="end" fontSize="lg" fontWeight="bold">
                  {tile.value}
                </Text>
              </Stack>
            ))}
          </SimpleGrid>
        )}

        {record && record.creditedMinutes > 0 && (
          <Text color="fg.muted">
            {t("days.card.credit", {
              type: typeLabel(record),
              credited: formatMinutesAsDuration(record.creditedMinutes),
            })}
          </Text>
        )}
        {record?.debitedLeaveField && record.debitedLeaveDays !== null && (
          <Text color="fg.muted">
            {t("days.card.debited", {
              field: t(`days.leaveFields.${record.debitedLeaveField}`),
              days: formatDecimalDays(record.debitedLeaveDays),
            })}
          </Text>
        )}

        {buttons.length > 0 && (
          <SimpleGrid
            role="group"
            aria-label={t("days.card.actionsLabel")}
            columns={2}
            gap="2"
            pt="1"
          >
            {buttons.map((action, index) => (
              <Button
                key={action}
                size="lg"
                minH="11"
                h="auto"
                py="2"
                whiteSpace="normal"
                borderRadius="xl"
                fontWeight="bold"
                disabled={!canSave}
                // The last button spans the row when it would stand alone.
                gridColumn={index === buttons.length - 1 && index % 2 === 0 ? "span 2" : undefined}
                {...(index === 0
                  ? { bg: "brand", color: "white", _hover: { bg: "brandHover" } }
                  : {
                      variant: "outline",
                      borderWidth: "1.5px",
                      borderColor: "brand",
                      color: "brand",
                      _hover: { bg: "brandTint" },
                    })}
                onClick={() => openAction(action)}
              >
                {t(`days.actions.${actionLabelKey(action, day.state, periods.length)}`)}
              </Button>
            ))}
          </SimpleGrid>
        )}
      </Stack>

      {dialog && <EditDayDialog day={day} mode={dialog} onClose={() => setDialog(null)} />}
    </Box>
  );
}
