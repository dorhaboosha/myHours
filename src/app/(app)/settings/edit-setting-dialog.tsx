"use client";

import { Alert, Button, CloseButton, Dialog, Field, Input, Portal, Stack } from "@chakra-ui/react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { CantSaveNote } from "@/components/connection/cant-save-note";
import { reportRequest, useCanSave } from "@/components/connection/connection-state";
import { dialogFromMdUp } from "@/components/dialog-styles";
import { TimeZonePicker, isListedTimeZone } from "@/components/settings/time-zone-picker";
import { WorkdaysPicker } from "@/components/settings/workdays-picker";
import type { Weekday } from "@/config/app.config";
import { updateSettingAction } from "./actions";
import { FIELD_TEXT_KEY, type SettingRow } from "./settings-list";

/** Balances may be negative: the phone's number pad has no minus sign, so the full keyboard. */
const TEXT_KEYBOARD = new Set(["vacationBalance", "sickBalance"]);

/** Changes one setting, as one question in the bot's /settings_edit (spec 5.3). */
export function EditSettingDialog({
  row,
  onClose,
}: {
  row: SettingRow;
  /** Closes the dialog; `saved` when the change was saved. */
  onClose: (saved?: boolean) => void;
}) {
  const t = useTranslations();
  const textKey = FIELD_TEXT_KEY[row.field];
  const inputRef = useRef<HTMLInputElement>(null);
  const isWorkdays = row.field === "workdays";
  const isTimeZone = row.field === "timeZone";
  const initialText = typeof row.initial === "string" ? row.initial : "";

  const [text, setText] = useState(initialText);
  const [otherZone, setOtherZone] = useState(isTimeZone && !isListedTimeZone(initialText));
  const [days, setDays] = useState<Weekday[]>(Array.isArray(row.initial) ? row.initial : []);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const canSave = useCanSave();

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !canSave) return;
    setPending(true);
    setMessage(null);
    try {
      const result = await updateSettingAction(row.field, isWorkdays ? days : text);
      if (result.ok) {
        onClose(true);
        return;
      }
      setError(result.fieldError);
      inputRef.current?.focus();
    } catch {
      reportRequest(false);
      // What was typed stays in the form.
      setMessage(t("settingsErrors.generic"));
    } finally {
      setPending(false);
    }
  }

  const label = t(`settingsFields.${textKey}.label`);
  const help = t.has(`settingsFields.${textKey}.help`) ? t(`settingsFields.${textKey}.help`) : null;

  return (
    <Dialog.Root
      open
      // Stays open while saving: a late answer could otherwise close a dialog opened since.
      onOpenChange={(details) => !details.open && !pending && onClose()}
      initialFocusEl={() => inputRef.current}
      size={{ base: "full", md: "md" }}
      placement="center"
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content asChild css={dialogFromMdUp}>
            <form noValidate onSubmit={save}>
              <Dialog.Header>
                <Dialog.Title>{label}</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>
                <Stack gap="4">
                  <CantSaveNote />
                  {isWorkdays ? (
                    <WorkdaysPicker
                      value={days}
                      onChange={(next) => {
                        setDays(next);
                        setError(null);
                      }}
                      error={error}
                    />
                  ) : isTimeZone ? (
                    <TimeZonePicker
                      value={text}
                      other={otherZone}
                      onChange={(value, other) => {
                        setText(value);
                        setOtherZone(other);
                        setError(null);
                      }}
                      error={error}
                    />
                  ) : (
                    <Field.Root invalid={!!error} required>
                      <Field.Label>{label}</Field.Label>
                      <Input
                        ref={inputRef}
                        size="lg"
                        dir="ltr"
                        textAlign="end"
                        autoComplete="off"
                        inputMode={TEXT_KEYBOARD.has(row.field) ? "text" : "decimal"}
                        value={text}
                        onChange={(event) => {
                          setText(event.target.value);
                          setError(null);
                        }}
                      />
                      {error ? (
                        <Field.ErrorText>{error}</Field.ErrorText>
                      ) : (
                        help && <Field.HelperText>{help}</Field.HelperText>
                      )}
                    </Field.Root>
                  )}
                  {message && (
                    <Alert.Root status="error">
                      <Alert.Indicator />
                      <Alert.Content>
                        <Alert.Description>{message}</Alert.Description>
                      </Alert.Content>
                    </Alert.Root>
                  )}
                </Stack>
              </Dialog.Body>
              <Dialog.Footer>
                <Dialog.ActionTrigger asChild>
                  <Button variant="outline" size="lg">
                    {t("common.cancel")}
                  </Button>
                </Dialog.ActionTrigger>
                <Button
                  type="submit"
                  size="lg"
                  loading={pending}
                  disabled={!canSave}
                  bg="brand"
                  color="white"
                  _hover={{ bg: "brandHover" }}
                >
                  {t("common.save")}
                </Button>
              </Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <CloseButton size="lg" aria-label={t("common.close")} />
              </Dialog.CloseTrigger>
            </form>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
