"use client";

import { Box, Button, Heading, HStack, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { Play, Plus, Square } from "lucide-react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useTransition, type ReactNode } from "react";
import { reportRequest, useCanSave } from "@/components/connection/connection-state";
import { toaster } from "@/components/toaster";
import { appConfig } from "@/config/app.config";
import { formatClockTime, localDateOf, minutesBetween } from "@/lib/clock";
import { formatBalance, formatLongDate, formatMinutesAsDuration } from "@/lib/format";
import { todayStatus, type TodayDay, type TodayView } from "@/modules/workday/today";
import { startWorkAction, stopWorkAction, type WorkdayActionResult } from "./actions";
import { useNow } from "./use-now";
import { ProgressRing } from "./progress-ring";

const MAX_PERIODS = appConfig.limits.maxWorkPeriodsPerDay;

/**
 * The "today" screen (spec 6.1, spec 12): the ring of the time counted against the
 * required time, the bot's /status numbers, today's periods, and one big button that
 * changes with the state. The numbers count up every minute in the browser.
 */
export function TodayScreen({ view, serverNow }: { view: TodayView; serverNow: Date }) {
  const now = useNow(serverNow);
  const router = useRouter();

  // Past midnight in the settings' time zone, the screen still shows yesterday: read it
  // again, which also brings up a period left open over midnight (spec 4).
  const timeZone = view.kind === "day" ? view.timeZone : null;
  const date = view.date;
  const dateNow = timeZone ? localDateOf(now, timeZone) : date;
  useEffect(() => {
    if (dateNow !== date) router.refresh();
  }, [dateNow, date, router]);

  return (
    <Stack
      gap="4"
      // Tall enough to keep the button at the bottom, by the thumb, above the tab bar.
      minH="calc(100dvh - 12rem - env(safe-area-inset-bottom))"
    >
      {view.kind === "previousDayOpen" ? (
        <PreviousDayOpen date={view.date} openDate={view.openDate} />
      ) : (
        <Today day={view} now={now} />
      )}
    </Stack>
  );
}

function Title({ date, children }: { date: string; children: ReactNode }) {
  return (
    <Stack gap="1">
      <Text color="fg.muted">{formatLongDate(date)}</Text>
      {/* Read out when it changes: "start" and "stop" change the whole screen. */}
      <Heading as="h1" size="2xl" fontWeight="extrabold" aria-live="polite">
        {children}
      </Heading>
    </Stack>
  );
}

/** A period is still open on an earlier date: it has to be closed first (spec 4). */
function PreviousDayOpen({ date, openDate }: { date: string; openDate: string }) {
  const t = useTranslations("today");
  return (
    <>
      <Title date={date}>{t("headings.previousDayOpen")}</Title>
      <Text fontSize="lg">{t("previousDayOpen", { date: formatLongDate(openDate) })}</Text>
      <Box flex="1" />
      <Button
        asChild
        h="16"
        borderRadius="2xl"
        bg="brand"
        color="white"
        fontSize="xl"
        fontWeight="bold"
        _hover={{ bg: "brandHover" }}
      >
        <NextLink href={`/days?date=${openDate}`}>{t("closeOpenDay")}</NextLink>
      </Button>
    </>
  );
}

function Today({ day, now }: { day: TodayDay; now: Date }) {
  const t = useTranslations();
  const canSave = useCanSave();
  const [pending, startTransition] = useTransition();
  const status = todayStatus(day, now);
  const record = day.record;
  const periods = record?.periods ?? [];
  const time = (moment: Date) => formatClockTime(moment, day.timeZone);

  function act(action: () => Promise<WorkdayActionResult>) {
    if (pending || !canSave) return;
    startTransition(async () => {
      try {
        const result = await action();
        // Refused: the screen was out of date, and the server sent the current one.
        if (!result.ok) toaster.create({ type: "error", title: result.message, closable: true });
      } catch {
        reportRequest(false);
        toaster.create({ type: "error", title: t("today.errors.generic"), closable: true });
      }
    });
  }

  const absenceType =
    record && record.recordType !== "WORK" ? t(`recordTypes.${record.recordType}`) : "";

  if (status.state === "fullDayAbsence") {
    return (
      <>
        <Title date={day.date}>{t("today.headings.fullDayAbsence", { type: absenceType })}</Title>
        <Text fontSize="lg">{t("today.fullDayAbsence")}</Text>
      </>
    );
  }

  const heading = t(`today.headings.${status.state}`);
  const progress = status.requiredMinutes > 0 ? status.countedMinutes / status.requiredMinutes : 1;
  const tiles: { label: string; value: string }[] =
    status.state === "notStarted"
      ? [
          { label: t("today.tiles.requiredToday"), value: duration(status.requiredMinutes) },
          { label: t("today.tiles.ifStartNow"), value: time(status.expectedEndTime) },
        ]
      : status.state === "working"
        ? [
            { label: t("today.tiles.remaining"), value: duration(status.remainingMinutes) },
            { label: t("today.tiles.expectedEnd"), value: time(status.expectedEndTime) },
            { label: t("today.tiles.balance"), value: formatBalance(status.balanceMinutes) },
          ]
        : [
            { label: t("today.tiles.worked"), value: duration(status.workedMinutes) },
            { label: t("today.tiles.required"), value: duration(status.requiredMinutes) },
            { label: t("today.tiles.balance"), value: formatBalance(status.balanceMinutes) },
          ];

  const working = status.state === "working";
  const another = status.state === "finished";

  return (
    <>
      <Title date={day.date}>{heading}</Title>

      <ProgressRing value={progress}>
        <Text
          as="span"
          dir="ltr"
          fontSize="2.75rem"
          fontWeight="extrabold"
          lineHeight="1"
          // Inside the smaller ring of a short phone.
          css={{ "@media (max-height: 700px)": { fontSize: "2.25rem" } }}
        >
          {duration(status.countedMinutes)}
        </Text>
        <Text as="span" color="fg.muted">
          {t("today.ofRequired", { required: duration(status.requiredMinutes) })}
        </Text>
      </ProgressRing>

      {status.creditedMinutes > 0 && record && (
        <Text color="fg.muted" textAlign="center">
          {t("today.credit", {
            worked: duration(status.workedMinutes),
            credited: duration(status.creditedMinutes),
            type: t.has(`halfDayTypes.${record.recordType}`)
              ? t(`halfDayTypes.${record.recordType}`)
              : absenceType,
          })}
        </Text>
      )}

      <SimpleGrid columns={tiles.length} gap="2">
        {tiles.map((tile) => (
          <Stack key={tile.label} gap="0.5" bg="brandTint" borderRadius="xl" px="3" py="2.5">
            <Text fontSize="sm" color="fg.muted">
              {tile.label}
            </Text>
            <Text dir="ltr" textAlign="end" fontSize="xl" fontWeight="bold">
              {tile.value}
            </Text>
          </Stack>
        ))}
      </SimpleGrid>

      {status.goalReached && (
        <Text color="fg.success" fontWeight="bold" textAlign="center">
          {t("today.goalReached")}
        </Text>
      )}

      {periods.length > 0 && (
        <Box
          as="section"
          aria-label={t("today.periods.label")}
          borderWidth="1px"
          borderRadius="xl"
          px="3.5"
          py="1.5"
        >
          {periods.map((period, index) => (
            <HStack
              key={period.startTime.toISOString()}
              justify="space-between"
              minH="11"
              borderTopWidth={index === 0 ? "0" : "1px"}
              borderColor="border.muted"
            >
              <HStack gap="2" fontSize="md">
                <Text as="span" color="fg.muted">
                  {t("today.periods.period", { number: index + 1 })}
                </Text>
                {period.endTime ? (
                  <Text as="span" dir="ltr">
                    {time(period.startTime)}–{time(period.endTime)}
                  </Text>
                ) : (
                  <>
                    <Text as="span" dir="ltr">
                      {time(period.startTime)}
                    </Text>
                    <Text as="span">– {t("today.periods.now")}</Text>
                    <Box
                      as="span"
                      w="2"
                      h="2"
                      borderRadius="full"
                      bg="brand"
                      role="img"
                      aria-label={t("today.periods.open")}
                    />
                  </>
                )}
              </HStack>
              <Text as="span" dir="ltr" fontWeight="bold">
                {duration(minutesBetween(period.startTime, period.endTime ?? now))}
              </Text>
            </HStack>
          ))}
        </Box>
      )}

      <Box flex="1" />

      {(working || status.canStart) && (
        // Stays in view above the tab bar, by the thumb, however long the page is.
        <Stack
          gap="2"
          position="sticky"
          bottom="calc(4rem + env(safe-area-inset-bottom))"
          bg="bg"
          py="3"
          mb="-3"
        >
          <Button
            h={another ? "15" : "17"}
            borderRadius="2xl"
            fontSize={another ? "xl" : "2xl"}
            fontWeight="extrabold"
            gap="3"
            {...(another
              ? {
                  variant: "outline",
                  borderWidth: "2px",
                  borderColor: "brand",
                  color: "brand",
                  _hover: { bg: "brandTint" },
                }
              : { bg: "brand", color: "white", _hover: { bg: "brandHover" } })}
            loading={pending}
            disabled={!canSave}
            onClick={() => act(working ? stopWorkAction : startWorkAction)}
          >
            {working ? (
              <Square fill="currentColor" aria-hidden />
            ) : another ? (
              <Plus strokeWidth={2.5} aria-hidden />
            ) : (
              <Play fill="currentColor" aria-hidden />
            )}
            {t(working ? "today.stop" : another ? "today.startAnother" : "today.start")}
          </Button>
          {another && (
            <Text fontSize="sm" color="fg.muted" textAlign="center">
              {t("today.periodsLeft", { max: MAX_PERIODS, left: status.periodsLeft })}
            </Text>
          )}
        </Stack>
      )}

      {status.state === "finished" && !status.canStart && (
        <Text color="fg.muted" textAlign="center">
          {t("today.periodLimit", { max: MAX_PERIODS })}
        </Text>
      )}
    </>
  );
}

function duration(minutes: number) {
  return formatMinutesAsDuration(minutes);
}
