"use client";

import { Box, Button, Heading, HStack, Stack, Text } from "@chakra-ui/react";
import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toaster } from "@/components/toaster";
import { useCloseOnLeave } from "@/components/use-close-on-leave";
import type { Weekday } from "@/config/app.config";
import type { SettingsField } from "@/modules/settings/validate";
import { EditSettingDialog } from "./edit-setting-dialog";

export type SettingRow = {
  field: SettingsField;
  /** The value as shown. */
  display: string;
  /** Numbers and times: left to right, so a "-" stays in front. */
  ltr?: boolean;
  /** What the edit form starts with: the text to type over, or the workdays. */
  initial: string | Weekday[];
};

/** The key of each field's texts in messages/he.json (settingsFields). */
export const FIELD_TEXT_KEY: Record<SettingsField, string> = {
  dailyRequiredMinutes: "dailyHours",
  cholHamoedRequiredMinutes: "cholHamoedHours",
  workdays: "workdays",
  timeZone: "timeZone",
  vacationAccrualRate: "vacationAccrualRate",
  sickAccrualRate: "sickAccrualRate",
  vacationBalance: "vacationBalance",
  sickBalance: "sickBalance",
};

/** The settings in their groups, each row with its value and an edit button. */
export function SettingsList({ groups }: { groups: { title: string; rows: SettingRow[] }[] }) {
  const t = useTranslations();
  const [editing, setEditing] = useState<SettingRow | null>(null);
  useCloseOnLeave(() => setEditing(null));

  return (
    <>
      {groups.map((group) => (
        <Stack key={group.title} as="section" gap="2">
          <Heading as="h2" size="lg">
            {group.title}
          </Heading>
          <Box borderWidth="1px" borderRadius="xl" px="4">
            {group.rows.map((row, index) => {
              const label = t(`settingsFields.${FIELD_TEXT_KEY[row.field]}.label`);
              return (
                <HStack
                  key={row.field}
                  justify="space-between"
                  gap="3"
                  py="2"
                  borderTopWidth={index === 0 ? "0" : "1px"}
                >
                  <Stack gap="0" minW="0">
                    <Text color="fg.muted" fontSize="sm">
                      {label}
                    </Text>
                    <Text fontSize="lg" fontWeight="bold" dir={row.ltr ? "ltr" : undefined}>
                      {row.display}
                    </Text>
                  </Stack>
                  <Button
                    variant="ghost"
                    size="lg"
                    minW="11"
                    px="2"
                    color="brand"
                    aria-label={t("settings.editLabel", { field: label })}
                    onClick={() => setEditing(row)}
                  >
                    <Pencil aria-hidden />
                  </Button>
                </HStack>
              );
            })}
          </Box>
        </Stack>
      ))}
      {editing && (
        <EditSettingDialog
          row={editing}
          onClose={(saved) => {
            setEditing(null);
            if (saved) toaster.create({ type: "success", title: t("settings.saved") });
          }}
        />
      )}
    </>
  );
}
