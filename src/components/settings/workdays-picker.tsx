"use client";

import { Box, Button, Fieldset, HStack, SimpleGrid, Text, chakra } from "@chakra-ui/react";
import { useTranslations } from "next-intl";
import { appConfig, type Weekday } from "@/config/app.config";

const DAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

function sameDays(a: readonly Weekday[], b: readonly Weekday[]) {
  return a.length === b.length && a.every((day) => b.includes(day));
}

/**
 * The workdays (spec 5.1): the bot's two choices, Sunday to Thursday and Monday to
 * Friday, as shortcuts, and any set of days, a checkbox for each.
 */
export function WorkdaysPicker({
  value,
  onChange,
  error,
}: {
  value: readonly Weekday[];
  onChange: (days: Weekday[]) => void;
  error?: string | null;
}) {
  const t = useTranslations();
  const presets = appConfig.settings.workdayPresets;

  function toggle(day: Weekday, on: boolean) {
    const next = on ? [...value, day] : value.filter((d) => d !== day);
    onChange(DAYS.filter((d) => next.includes(d)));
  }

  return (
    <Fieldset.Root invalid={!!error}>
      <Fieldset.Legend fontSize="md" fontWeight="medium" color="fg" mb="2">
        {t("settingsFields.workdays.label")}
      </Fieldset.Legend>
      {/* Close together: seven boxes of 44px fit a full-screen dialog on a 375px phone. */}
      <SimpleGrid columns={7} gap="0.5">
        {DAYS.map((day) => {
          const on = value.includes(day);
          return (
            <Box
              key={day}
              as="label"
              minH="11"
              display="flex"
              alignItems="center"
              justifyContent="center"
              borderRadius="lg"
              borderWidth="1px"
              borderColor={on ? "brand" : "border"}
              bg={on ? "brand" : "bg"}
              color={on ? "white" : "fg"}
              fontWeight={on ? "bold" : "normal"}
              cursor="pointer"
              _focusWithin={{ outline: "2px solid", outlineColor: "brand", outlineOffset: "2px" }}
            >
              <chakra.input
                type="checkbox"
                srOnly
                checked={on}
                onChange={(event) => toggle(day, event.target.checked)}
                aria-label={t(`weekdays.long.${day}`)}
              />
              <Text as="span" aria-hidden>
                {t(`weekdays.short.${day}`)}
              </Text>
            </Box>
          );
        })}
      </SimpleGrid>
      <HStack gap="2" mt="2" flexWrap="wrap">
        <Text as="span" fontSize="sm" color="fg.muted">
          {t("settingsFields.workdays.presets")}
        </Text>
        {(["sundayToThursday", "mondayToFriday"] as const).map((preset) => (
          <Button
            key={preset}
            size="md"
            variant="outline"
            minH="11"
            aria-pressed={sameDays(value, presets[preset])}
            onClick={() => onChange([...presets[preset]])}
          >
            {t(`settingsFields.workdays.${preset}`)}
          </Button>
        ))}
      </HStack>
      {error && <Fieldset.ErrorText>{error}</Fieldset.ErrorText>}
    </Fieldset.Root>
  );
}
