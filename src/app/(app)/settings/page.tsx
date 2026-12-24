import { Container, Heading, Skeleton, Stack } from "@chakra-ui/react";
import { useTranslations } from "next-intl";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import type { Weekday } from "@/config/app.config";
import { formatDecimalDays, formatMinutesAsDuration } from "@/lib/format";
import { requireUser } from "@/modules/auth/current-user";
import { isAppError } from "@/modules/errors";
import { applyPendingLeaveAccrual } from "@/modules/leave/balance";
import { SettingsList, type SettingRow } from "./settings-list";
import { SignOutButton } from "./sign-out-button";

// The settings (spec 5.3, the bot's /settings and /settings_edit): every field with its
// value, each changed on its own. The heading renders at once; the part that reads the
// data streams in behind its own Suspense boundary, as Cache Components needs.
export default function SettingsPage() {
  const t = useTranslations("settings");
  return (
    <Container as="main" maxW="2xl" py="6">
      <Stack gap="6">
        <Heading as="h1" size="2xl">
          {t("title")}
        </Heading>
        <Suspense fallback={<Skeleton h="96" />}>
          <SettingsContent />
        </Suspense>
      </Stack>
    </Container>
  );
}

/** Hours a day as the form takes them back: decimal hours, 528 → "8.8". */
function minutesAsDecimalHours(minutes: number): string {
  return String(Math.round((minutes / 60) * 10000) / 10000);
}

async function SettingsContent() {
  const user = await requireUser();
  // The balances shown are today's: the monthly accrual is caught up first, as the
  // bot's /balance does (spec 9). A balance typed here then replaces today's value.
  const settings = await applyPendingLeaveAccrual(user.key).catch((error: unknown) => {
    // The layout sends a member without settings to the first-time setup, but it renders
    // at the same time as this page, which can get here first.
    if (isAppError(error, "USER_SETTINGS_NOT_FOUND")) redirect("/setup");
    throw error;
  });
  const t = await getTranslations();

  const workdays = [...(settings.workdays as Weekday[])].sort((a, b) => a - b);
  const zoneLabel = t.has(`timeZones.${settings.timeZone}`)
    ? t(`timeZones.${settings.timeZone}`)
    : settings.timeZone;
  const chol = settings.cholHamoedRequiredMinutes;

  const work: SettingRow[] = [
    {
      field: "dailyRequiredMinutes",
      display: formatMinutesAsDuration(settings.dailyRequiredMinutes),
      ltr: true,
      initial: minutesAsDecimalHours(settings.dailyRequiredMinutes),
    },
    {
      field: "cholHamoedRequiredMinutes",
      display:
        chol === null
          ? t("settingsFields.cholHamoedHours.sameAsDaily")
          : formatMinutesAsDuration(chol),
      ltr: chol !== null,
      initial: chol === null ? "0" : minutesAsDecimalHours(chol),
    },
    {
      field: "workdays",
      display: workdays.map((day) => t(`weekdays.short.${day}`)).join(", "),
      initial: workdays,
    },
    { field: "timeZone", display: zoneLabel, initial: settings.timeZone },
  ];
  const leave: SettingRow[] = [
    {
      field: "vacationAccrualRate",
      display: formatDecimalDays(settings.vacationAccrualRate),
      ltr: true,
      initial: String(settings.vacationAccrualRate),
    },
    {
      field: "sickAccrualRate",
      display: formatDecimalDays(settings.sickAccrualRate),
      ltr: true,
      initial: String(settings.sickAccrualRate),
    },
    {
      field: "vacationBalance",
      display: formatDecimalDays(settings.vacationBalance),
      ltr: true,
      initial: formatDecimalDays(settings.vacationBalance),
    },
    {
      field: "sickBalance",
      display: formatDecimalDays(settings.sickBalance),
      ltr: true,
      initial: formatDecimalDays(settings.sickBalance),
    },
  ];

  return (
    <Stack gap="6">
      <SettingsList
        groups={[
          { title: t("settings.work"), rows: work },
          { title: t("settings.leave"), rows: leave },
        ]}
      />
      <Stack gap="3" align="start">
        <Heading as="h2" size="lg">
          {t("settings.account")}
        </Heading>
        <SignOutButton label={t("settings.signOut")} />
      </Stack>
    </Stack>
  );
}
