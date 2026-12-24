"use client";

import { Field, Input, NativeSelect, Stack } from "@chakra-ui/react";
import { useTranslations } from "next-intl";
import { appConfig } from "@/config/app.config";

const OTHER = "other";

/** Whether the zone is one of the short list's (otherwise it is typed in). */
export function isListedTimeZone(zone: string): boolean {
  return (appConfig.settings.timeZoneChoices as readonly string[]).includes(zone);
}

/**
 * The time zone (spec 5.1): the bot's short list, or "another", with any IANA name
 * typed in. `value` is the zone, or the text typed for "another".
 */
export function TimeZonePicker({
  value,
  other,
  onChange,
  error,
}: {
  value: string;
  /** Whether "another" is chosen. */
  other: boolean;
  onChange: (value: string, other: boolean) => void;
  error?: string | null;
}) {
  const t = useTranslations();

  return (
    <Stack gap="3">
      <Field.Root invalid={!!error && !other}>
        <Field.Label>{t("settingsFields.timeZone.label")}</Field.Label>
        <NativeSelect.Root size="lg">
          <NativeSelect.Field
            value={other ? OTHER : value}
            onChange={(event) => {
              const chosen = event.target.value;
              if (chosen === OTHER) onChange("", true);
              else onChange(chosen, false);
            }}
          >
            {appConfig.settings.timeZoneChoices.map((zone) => (
              <option key={zone} value={zone}>
                {t(`timeZones.${zone}`)}
              </option>
            ))}
            <option value={OTHER}>{t("timeZones.other")}</option>
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
        {error && !other && <Field.ErrorText>{error}</Field.ErrorText>}
      </Field.Root>
      {other && (
        <Field.Root invalid={!!error} required>
          <Field.Label>{t("settingsFields.timeZone.otherLabel")}</Field.Label>
          <Input
            size="lg"
            dir="ltr"
            textAlign="end"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={value}
            onChange={(event) => onChange(event.target.value, true)}
          />
          {error ? (
            <Field.ErrorText>{error}</Field.ErrorText>
          ) : (
            <Field.HelperText>{t("settingsFields.timeZone.otherHelp")}</Field.HelperText>
          )}
        </Field.Root>
      )}
    </Stack>
  );
}
