"use client";

import { Alert } from "@chakra-ui/react";
import { useTranslations } from "next-intl";
import { useCanSave } from "./connection-state";

/**
 * In an open form while there's no connection (spec 12): why "save" is off. What was typed
 * stays, and can be saved once the connection is back.
 */
export function CantSaveNote() {
  const t = useTranslations("connection");
  if (useCanSave()) return null;
  return (
    <Alert.Root status="warning">
      <Alert.Indicator />
      <Alert.Title>{t("cantSave")}</Alert.Title>
    </Alert.Root>
  );
}
