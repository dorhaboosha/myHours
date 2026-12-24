import { describe, expect, it } from "vitest";
import type { AbsencePortion } from "@/generated/prisma/enums";
import {
  ABSENCE_TYPES,
  canLogHours,
  isAbsenceRecordType,
  requiresPortionChoice,
  resolveAbsenceTerms,
  type AbsenceRecordType,
  type AbsenceTerms,
} from "./record-type";

describe("isAbsenceRecordType", () => {
  it("is false for WORK only", () => {
    expect(isAbsenceRecordType("WORK")).toBe(false);
    for (const type of ABSENCE_TYPES) expect(isAbsenceRecordType(type), type).toBe(true);
  });

  it("lists the six absence types", () => {
    expect([...ABSENCE_TYPES].sort()).toEqual(
      ["ELECTION", "HOLIDAY", "HOLIDAY_EVE", "SICK", "UNPAID_ABSENCE", "VACATION"].sort(),
    );
  });
});

describe("requiresPortionChoice", () => {
  it("is true for VACATION and SICK", () => {
    expect(requiresPortionChoice("VACATION")).toBe(true);
    expect(requiresPortionChoice("SICK")).toBe(true);
  });

  it("is false for the types with a fixed portion", () => {
    for (const type of ["HOLIDAY", "HOLIDAY_EVE", "ELECTION", "UNPAID_ABSENCE"] as const) {
      expect(requiresPortionChoice(type), type).toBe(false);
    }
  });
});

describe("resolveAbsenceTerms", () => {
  const required = 528; // 8:48
  const half = 264;

  const cases: [AbsenceRecordType, AbsencePortion, AbsenceTerms][] = [
    [
      "HOLIDAY",
      "FULL",
      {
        portion: "FULL",
        creditedMinutes: required,
        debitField: null,
        debitDays: null,
        allowsWorkHours: false,
      },
    ],
    [
      "ELECTION",
      "FULL",
      {
        portion: "FULL",
        creditedMinutes: required,
        debitField: null,
        debitDays: null,
        allowsWorkHours: false,
      },
    ],
    [
      "UNPAID_ABSENCE",
      "FULL",
      {
        portion: "FULL",
        creditedMinutes: 0,
        debitField: null,
        debitDays: null,
        allowsWorkHours: false,
      },
    ],
    [
      "VACATION",
      "FULL",
      {
        portion: "FULL",
        creditedMinutes: required,
        debitField: "VACATION",
        debitDays: 1,
        allowsWorkHours: false,
      },
    ],
    [
      "VACATION",
      "HALF",
      {
        portion: "HALF",
        creditedMinutes: half,
        debitField: "VACATION",
        debitDays: 0.5,
        allowsWorkHours: true,
      },
    ],
    [
      "SICK",
      "FULL",
      {
        portion: "FULL",
        creditedMinutes: required,
        debitField: "SICK",
        debitDays: 1,
        allowsWorkHours: false,
      },
    ],
    [
      "SICK",
      "HALF",
      {
        portion: "HALF",
        creditedMinutes: half,
        debitField: "SICK",
        debitDays: 0.5,
        allowsWorkHours: true,
      },
    ],
    [
      "HOLIDAY_EVE",
      "FULL",
      {
        portion: "FULL",
        creditedMinutes: required,
        debitField: "VACATION",
        debitDays: 0.5,
        allowsWorkHours: false,
      },
    ],
    [
      "HOLIDAY_EVE",
      "HALF",
      {
        portion: "HALF",
        creditedMinutes: half,
        debitField: null,
        debitDays: null,
        allowsWorkHours: true,
      },
    ],
  ];

  it.each(cases)("%s %s", (type, portion, expected) => {
    expect(resolveAbsenceTerms(type, portion, required)).toEqual(expected);
  });

  it("saves HALF as FULL for the types that can't be split", () => {
    for (const type of ["HOLIDAY", "ELECTION", "UNPAID_ABSENCE"] as const) {
      expect(resolveAbsenceTerms(type, "HALF", required)).toEqual(
        resolveAbsenceTerms(type, "FULL", required),
      );
    }
  });

  it("floors half a day for an odd number of required minutes", () => {
    expect(resolveAbsenceTerms("VACATION", "HALF", 529).creditedMinutes).toBe(264);
    expect(resolveAbsenceTerms("HOLIDAY_EVE", "HALF", 529).creditedMinutes).toBe(264);
  });
});

describe("canLogHours", () => {
  it("is true for WORK", () => {
    expect(canLogHours({ recordType: "WORK" })).toBe(true);
  });

  it("is true for a half-day absence", () => {
    expect(canLogHours({ recordType: "VACATION", absencePortion: "HALF" })).toBe(true);
    expect(canLogHours({ recordType: "HOLIDAY_EVE", absencePortion: "HALF" })).toBe(true);
  });

  it("is false for a full-day absence", () => {
    expect(canLogHours({ recordType: "VACATION", absencePortion: "FULL" })).toBe(false);
    expect(canLogHours({ recordType: "HOLIDAY", absencePortion: "FULL" })).toBe(false);
  });

  it("is false for an absence with no portion", () => {
    expect(canLogHours({ recordType: "SICK", absencePortion: null })).toBe(false);
    expect(canLogHours({ recordType: "SICK" })).toBe(false);
  });
});
