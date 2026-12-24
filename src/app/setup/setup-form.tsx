"use client";

import { Alert, Button, Field, Input, Stack, Text } from "@chakra-ui/react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CantSaveNote } from "@/components/connection/cant-save-note";
import { reportRequest, useCanSave } from "@/components/connection/connection-state";
import { TimeZonePicker } from "@/components/settings/time-zone-picker";
import { WorkdaysPicker } from "@/components/settings/workdays-picker";
import { appConfig, type Weekday } from "@/config/app.config";
import type { SetupInput } from "@/modules/settings/validate";
import { setupAction } from "./actions";

type FieldErrors = Partial<Record<keyof SetupInput, string>>;

/**
 * The bot's /setup questions on one screen (spec 5.2): hours a day, workdays, time zone
 * and the two monthly rates, with the bot's defaults filled in.
 */
export function SetupForm() {
  const t = useTranslations();
  const { settings } = appConfig;
  const [dailyHours, setDailyHours] = useState("");
  const [workdays, setWorkdays] = useState<Weekday[]>([...settings.defaultWorkdays]);
  const [timeZone, setTimeZone] = useState<string>(settings.defaultTimeZone);
  const [otherZone, setOtherZone] = useState(false);
  const [vacationRate, setVacationRate] = useState(String(settings.defaultVacationAccrualRate));
  const [sickRate, setSickRate] = useState(String(settings.defaultSickAccrualRate));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const canSave = useCanSave();
  const router = useRouter();

  function clear(field: keyof SetupInput) {
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !canSave) return;
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await setupAction({
          dailyHours,
          workdays,
          timeZone,
          vacationAccrualRate: vacationRate,
          sickAccrualRate: sickRate,
        });
        // Saved: on to "today". The button stays busy until it shows.
        if (result.ok) router.replace("/");
        else if ("fieldErrors" in result) setErrors(result.fieldErrors);
        else setMessage(result.message);
      } catch {
        reportRequest(false);
        setMessage(t("settingsErrors.generic"));
      }
    });
  }

  const rateHelp = (value: number) => t("setup.rateHelp", { default: value });

  return (
    <form onSubmit={submit} noValidate>
      <Stack gap="6">
        <CantSaveNote />
        <Field.Root invalid={!!errors.dailyHours} required>
          <Field.Label>{t("settingsFields.dailyHours.label")}</Field.Label>
          <Input
            size="lg"
            inputMode="decimal"
            dir="ltr"
            textAlign="end"
            autoComplete="off"
            value={dailyHours}
            onChange={(event) => {
              setDailyHours(event.target.value);
              clear("dailyHours");
            }}
          />
          {errors.dailyHours ? (
            <Field.ErrorText>{errors.dailyHours}</Field.ErrorText>
          ) : (
            <Field.HelperText>{t("settingsFields.dailyHours.help")}</Field.HelperText>
          )}
        </Field.Root>

        <WorkdaysPicker
          value={workdays}
          onChange={(days) => {
            setWorkdays(days);
            clear("workdays");
          }}
          error={errors.workdays}
        />

        <TimeZonePicker
          value={timeZone}
          other={otherZone}
          onChange={(value, other) => {
            setTimeZone(value);
            setOtherZone(other);
            clear("timeZone");
          }}
          error={errors.timeZone}
        />

        <Field.Root invalid={!!errors.vacationAccrualRate}>
          <Field.Label>{t("settingsFields.vacationAccrualRate.label")}</Field.Label>
          <Input
            size="lg"
            inputMode="decimal"
            dir="ltr"
            textAlign="end"
            autoComplete="off"
            value={vacationRate}
            onChange={(event) => {
              setVacationRate(event.target.value);
              clear("vacationAccrualRate");
            }}
          />
          {errors.vacationAccrualRate ? (
            <Field.ErrorText>{errors.vacationAccrualRate}</Field.ErrorText>
          ) : (
            <Field.HelperText>{rateHelp(settings.defaultVacationAccrualRate)}</Field.HelperText>
          )}
        </Field.Root>

        <Field.Root invalid={!!errors.sickAccrualRate}>
          <Field.Label>{t("settingsFields.sickAccrualRate.label")}</Field.Label>
          <Input
            size="lg"
            inputMode="decimal"
            dir="ltr"
            textAlign="end"
            autoComplete="off"
            value={sickRate}
            onChange={(event) => {
              setSickRate(event.target.value);
              clear("sickAccrualRate");
            }}
          />
          {errors.sickAccrualRate ? (
            <Field.ErrorText>{errors.sickAccrualRate}</Field.ErrorText>
          ) : (
            <Field.HelperText>{rateHelp(settings.defaultSickAccrualRate)}</Field.HelperText>
          )}
        </Field.Root>

        <Text color="fg.muted">{t("setup.accrualNote")}</Text>

        {message && (
          <Alert.Root status="error">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{message}</Alert.Description>
            </Alert.Content>
          </Alert.Root>
        )}

        <Button
          type="submit"
          size="lg"
          loading={pending}
          disabled={!canSave}
          bg="brand"
          color="white"
          _hover={{ bg: "brandHover" }}
        >
          {t("setup.submit")}
        </Button>
      </Stack>
    </form>
  );
}
