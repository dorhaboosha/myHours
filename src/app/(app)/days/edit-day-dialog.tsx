"use client";

import {
  Alert,
  Button,
  CloseButton,
  Dialog,
  Field,
  Fieldset,
  Input,
  Portal,
  RadioGroup,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { CantSaveNote } from "@/components/connection/cant-save-note";
import { reportRequest, useCanSave } from "@/components/connection/connection-state";
import { dialogFromMdUp } from "@/components/dialog-styles";
import { toaster } from "@/components/toaster";
import type { AbsencePortion } from "@/generated/prisma/enums";
import { formatClockTime } from "@/lib/clock";
import { formatLongDate, ltrIsolate } from "@/lib/format";
import { actionLabelKey } from "@/modules/workday/days";
import type { DayPeriod, DayView } from "@/modules/workday/edit-day";
import {
  ABSENCE_TYPES,
  requiresPortionChoice,
  resolveAbsenceTerms,
  type AbsenceRecordType,
} from "@/modules/workday/record-type";
import { editDayAction, type EditDayInput, type EditDayResult } from "./actions";
import { useTypeLabel } from "./type-label";

/** The changes that take a start and an end time. */
type TimesAction = "SET_START_AND_END_HOURS" | "CONVERT_TO_WORK" | "LOG_HOURS" | "ADD_WORK_PERIOD";

export type DialogMode =
  | { kind: "times"; action: TimesAction }
  | { kind: "times"; action: "EDIT_WORK_PERIOD"; period: DayPeriod }
  | { kind: "end"; openPeriod: DayPeriod }
  | { kind: "absence" }
  | { kind: "delete"; period: DayPeriod; number: number; range: string; last: boolean };

const PORTIONS: AbsencePortion[] = ["FULL", "HALF"];

/** A choice of a radio group, at least 44px high to tap (spec 12). */
function Choice({ value, label }: { value: string; label: string }) {
  return (
    <RadioGroup.Item value={value} minH="11">
      <RadioGroup.ItemHiddenInput />
      <RadioGroup.ItemIndicator />
      <RadioGroup.ItemText fontSize="md">{label}</RadioGroup.ItemText>
    </RadioGroup.Item>
  );
}

/** One change to the day: its question, then save (spec 8, one step of the bot's /edit). */
export function EditDayDialog({
  day,
  mode,
  onClose,
}: {
  day: DayView;
  mode: DialogMode;
  onClose: () => void;
}) {
  const t = useTranslations();
  const typeLabel = useTypeLabel();
  const canSave = useCanSave();
  const firstInputRef = useRef<HTMLInputElement>(null);
  const time = (moment: Date) => formatClockTime(moment, day.timeZone);
  const editing = mode.kind === "times" && mode.action === "EDIT_WORK_PERIOD" ? mode.period : null;

  const [start, setStart] = useState(editing ? time(editing.startTime) : "");
  const [end, setEnd] = useState(editing?.endTime ? time(editing.endTime) : "");
  const [type, setType] = useState<AbsenceRecordType | null>(null);
  const [portion, setPortion] = useState<AbsencePortion | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [endError, setEndError] = useState<string | null>(null);
  const [typeError, setTypeError] = useState<string | null>(null);
  const [portionError, setPortionError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const periodCount = day.periods.length;
  const asksPortion = type !== null && (requiresPortionChoice(type) || type === "HOLIDAY_EVE");

  /** The change to send, or null after showing what is missing. */
  function input(): EditDayInput | null {
    const date = day.date;
    if (mode.kind === "delete") {
      return { action: "DELETE_WORK_PERIOD", date, periodId: mode.period.id };
    }
    if (mode.kind === "absence") {
      if (type === null) {
        setTypeError(t("days.errors.typeRequired"));
        return null;
      }
      if (asksPortion && portion === null) {
        setPortionError(
          t(type === "HOLIDAY_EVE" ? "days.errors.eveRequired" : "days.errors.portionRequired"),
        );
        return null;
      }
      return { action: "MARK_ABSENCE", date, type, ...(portion && { portion }) };
    }
    const missingStart = mode.kind === "times" && start === "";
    const missingEnd = end === "";
    setStartError(missingStart ? t("days.errors.timeRequired") : null);
    setEndError(missingEnd ? t("days.errors.timeRequired") : null);
    if (missingStart || missingEnd) return null;
    if (mode.kind === "end") return { action: "SET_END_HOUR", date, end };
    if (mode.action === "EDIT_WORK_PERIOD") {
      return { action: "EDIT_WORK_PERIOD", date, periodId: mode.period.id, start, end };
    }
    return { action: mode.action, date, start, end };
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !canSave) return;
    setMessage(null);
    const change = input();
    if (!change) return;
    setPending(true);
    let result: EditDayResult;
    try {
      result = await editDayAction(change);
    } catch {
      reportRequest(false);
      // What was entered stays in the form.
      setMessage(t("days.errors.generic"));
      setPending(false);
      return;
    }
    setPending(false);
    if (result.ok) {
      toaster.create({
        type: "success",
        title: result.title,
        description: result.lines.length > 0 ? result.lines.join("\n") : undefined,
        closable: true,
      });
      onClose();
    } else if (result.conflict) {
      // The day changed elsewhere: the card now shows it as it is.
      toaster.create({ type: "error", title: result.message, closable: true });
      onClose();
    } else if (result.fieldError) {
      setEndError(result.fieldError);
    } else {
      setMessage(result.message ?? t("days.errors.generic"));
    }
  }

  const title =
    mode.kind === "delete"
      ? t("days.dialog.deleteTitle", { number: mode.number })
      : mode.kind === "end"
        ? t("days.actions.SET_END_HOUR")
        : mode.kind === "absence"
          ? t(`days.actions.${actionLabelKey("MARK_ABSENCE", day.state, periodCount)}`)
          : mode.action === "EDIT_WORK_PERIOD"
            ? t("days.actions.editPeriod", {
                number: day.periods.findIndex((p) => p.id === mode.period.id) + 1,
              })
            : t(`days.actions.${actionLabelKey(mode.action, day.state, periodCount)}`);

  // What else the change does to the day, said before saving.
  const notes: string[] = [];
  if (mode.kind === "times") {
    if (mode.action === "SET_START_AND_END_HOURS") {
      if (day.state === "ABSENCE_RECORD") notes.push(t("days.dialog.replacesAbsence"));
      if (periodCount > 0) notes.push(t("days.dialog.replacesPeriods"));
    } else if (mode.action === "CONVERT_TO_WORK") {
      notes.push(t("days.dialog.convertToWork"));
      if (periodCount > 0) notes.push(t("days.dialog.replacesPeriods"));
    } else if (mode.action === "LOG_HOURS") {
      notes.push(t("days.dialog.logHoursKeepsHalfDay"));
      if (periodCount > 0) notes.push(t("days.dialog.replacesPeriods"));
    }
  } else if (mode.kind === "end") {
    notes.push(t("days.dialog.openSince", { start: time(mode.openPeriod.startTime) }));
  } else if (
    mode.kind === "absence" &&
    periodCount > 0 &&
    type !== null &&
    (!asksPortion || portion !== null) &&
    !resolveAbsenceTerms(type, portion ?? "FULL", day.requiredMinutes).allowsWorkHours
  ) {
    notes.push(t("days.dialog.clearsHours"));
  }

  function confirmText(m: Extract<DialogMode, { kind: "delete" }>) {
    if (!m.last) return t("days.dialog.confirmDelete", { range: ltrIsolate(m.range) });
    return day.record && day.record.recordType !== "WORK"
      ? t("days.dialog.confirmDeleteLastHalfDay", {
          range: ltrIsolate(m.range),
          type: typeLabel(day.record),
        })
      : t("days.dialog.confirmDeleteLastWork", { range: ltrIsolate(m.range) });
  }

  const timeField = (
    which: "start" | "end",
    value: string,
    setValue: (value: string) => void,
    error: string | null,
    setError: (error: string | null) => void,
    first: boolean,
  ) => (
    <Field.Root invalid={!!error} required>
      <Field.Label>{t(`days.dialog.${which}`)}</Field.Label>
      <Input
        ref={first ? firstInputRef : undefined}
        type="time"
        size="lg"
        dir="ltr"
        textAlign="end"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setError(null);
          if (which === "start") setEndError(null);
        }}
      />
      {error && <Field.ErrorText>{error}</Field.ErrorText>}
    </Field.Root>
  );

  return (
    <Dialog.Root
      open
      // Stays open while saving: a late answer could otherwise close a dialog opened since.
      onOpenChange={(details) => !details.open && !pending && onClose()}
      initialFocusEl={() => firstInputRef.current}
      size={{ base: "full", md: "md" }}
      placement="center"
      role={mode.kind === "delete" ? "alertdialog" : "dialog"}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content asChild css={dialogFromMdUp}>
            <form noValidate onSubmit={save}>
              <Dialog.Header>
                <Stack gap="0.5">
                  <Dialog.Title>{title}</Dialog.Title>
                  <Dialog.Description color="fg.muted">
                    {formatLongDate(day.date)}
                  </Dialog.Description>
                </Stack>
              </Dialog.Header>
              <Dialog.Body>
                <Stack gap="4">
                  <CantSaveNote />
                  {notes.map((note) => (
                    <Text key={note}>{note}</Text>
                  ))}

                  {mode.kind === "delete" && <Text fontSize="lg">{confirmText(mode)}</Text>}

                  {mode.kind === "times" &&
                    timeField("start", start, setStart, startError, setStartError, true)}
                  {(mode.kind === "times" || mode.kind === "end") &&
                    timeField("end", end, setEnd, endError, setEndError, mode.kind === "end")}

                  {mode.kind === "absence" && (
                    <>
                      <Fieldset.Root invalid={!!typeError}>
                        <Fieldset.Legend fontSize="md" fontWeight="medium">
                          {t("days.dialog.absenceType")}
                        </Fieldset.Legend>
                        <RadioGroup.Root
                          value={type}
                          onValueChange={(details) => {
                            setType(details.value as AbsenceRecordType);
                            setPortion(null);
                            setTypeError(null);
                            setPortionError(null);
                          }}
                        >
                          <Stack gap="0">
                            {ABSENCE_TYPES.map((value) => (
                              <Choice key={value} value={value} label={t(`recordTypes.${value}`)} />
                            ))}
                          </Stack>
                        </RadioGroup.Root>
                        {typeError && <Fieldset.ErrorText>{typeError}</Fieldset.ErrorText>}
                      </Fieldset.Root>

                      {asksPortion && (
                        <Fieldset.Root invalid={!!portionError}>
                          <Fieldset.Legend fontSize="md" fontWeight="medium">
                            {t(
                              type === "HOLIDAY_EVE"
                                ? "days.dialog.eveCoverage"
                                : "days.dialog.portion",
                            )}
                          </Fieldset.Legend>
                          <RadioGroup.Root
                            value={portion}
                            onValueChange={(details) => {
                              setPortion(details.value as AbsencePortion);
                              setPortionError(null);
                            }}
                          >
                            <Stack gap="0">
                              {PORTIONS.map((value) => (
                                <Choice
                                  key={value}
                                  value={value}
                                  label={t(
                                    type === "HOLIDAY_EVE"
                                      ? `days.dialog.eveOptions.${value}`
                                      : `days.dialog.portions.${value}`,
                                  )}
                                />
                              ))}
                            </Stack>
                          </RadioGroup.Root>
                          {portionError && <Fieldset.ErrorText>{portionError}</Fieldset.ErrorText>}
                        </Fieldset.Root>
                      )}
                    </>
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
                  color="white"
                  {...(mode.kind === "delete"
                    ? { bg: "red.700", _hover: { bg: "red.800" } }
                    : { bg: "brand", _hover: { bg: "brandHover" } })}
                >
                  {mode.kind === "delete" ? t("days.dialog.delete") : t("common.save")}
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
