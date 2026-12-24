import { describe, expect, it } from "vitest";
import { computeLeaveAccrualCatchUp, initialAccrual, type AccrualSettingsInput } from "./accrual";

function settings(overrides: Partial<AccrualSettingsInput> = {}): AccrualSettingsInput {
  return {
    timeZone: "UTC",
    createdAt: new Date("2026-01-15T00:00:00.000Z"),
    accrualAnchorAt: null,
    accrualAppliedThrough: null,
    vacationAccrualRate: 1,
    sickAccrualRate: 1.5,
    ...overrides,
  };
}

const at = (iso: string) => new Date(iso);

describe("computeLeaveAccrualCatchUp", () => {
  describe("first run (no anchor yet)", () => {
    it("anchors to createdAt and owes nothing in the month of createdAt", () => {
      const result = computeLeaveAccrualCatchUp(
        settings({ createdAt: at("2026-06-10T00:00:00.000Z") }),
        at("2026-06-20T00:00:00.000Z"),
      );
      expect(result.vacationDelta).toBe(0);
      expect(result.sickDelta).toBe(0);
      expect(result.changed).toBe(true); // the anchor must still be saved
      expect(result.accrualAnchorAt.toISOString()).toBe("2026-06-10T00:00:00.000Z");
      expect(result.accrualAppliedThrough.toISOString()).toBe("2026-06-01T00:00:00.000Z");
    });

    it("credits every month since createdAt at once", () => {
      // createdAt Jan 15: by June 20, Feb 1, Mar 1, Apr 1, May 1 and Jun 1 have passed.
      const result = computeLeaveAccrualCatchUp(settings(), at("2026-06-20T00:00:00.000Z"));
      expect(result.vacationDelta).toBe(5);
      expect(result.sickDelta).toBe(7.5);
      expect(result.changed).toBe(true);
      expect(result.accrualAppliedThrough.toISOString()).toBe("2026-06-01T00:00:00.000Z");
    });

    it("also treats a null accrualAppliedThrough with an anchor as a first run", () => {
      const result = computeLeaveAccrualCatchUp(
        settings({ accrualAnchorAt: at("2026-03-01T00:00:00.000Z"), accrualAppliedThrough: null }),
        at("2026-03-15T00:00:00.000Z"),
      );
      // Anchored to createdAt, not the stray accrualAnchorAt.
      expect(result.accrualAnchorAt.toISOString()).toBe("2026-01-15T00:00:00.000Z");
    });
  });

  it("does nothing when the current month was already applied", () => {
    const result = computeLeaveAccrualCatchUp(
      settings({
        accrualAnchorAt: at("2026-01-15T00:00:00.000Z"),
        accrualAppliedThrough: at("2026-06-01T00:00:00.000Z"),
      }),
      at("2026-06-25T00:00:00.000Z"),
    );
    expect(result).toMatchObject({ vacationDelta: 0, sickDelta: 0, changed: false });
    expect(result.accrualAppliedThrough.toISOString()).toBe("2026-06-01T00:00:00.000Z");
  });

  it("credits exactly one month on the 1st of the next month", () => {
    const result = computeLeaveAccrualCatchUp(
      settings({
        accrualAnchorAt: at("2026-05-01T00:00:00.000Z"),
        accrualAppliedThrough: at("2026-05-01T00:00:00.000Z"),
      }),
      at("2026-06-01T00:00:00.000Z"),
    );
    expect(result).toMatchObject({ vacationDelta: 1, sickDelta: 1.5, changed: true });
    expect(result.accrualAppliedThrough.toISOString()).toBe("2026-06-01T00:00:00.000Z");
  });

  it("credits a gap of several years at once, with no cap", () => {
    const result = computeLeaveAccrualCatchUp(
      settings({
        accrualAnchorAt: at("2023-01-01T00:00:00.000Z"),
        accrualAppliedThrough: at("2023-01-01T00:00:00.000Z"),
      }),
      at("2026-01-01T00:00:00.000Z"),
    );
    expect(result.vacationDelta).toBe(36);
    expect(result.sickDelta).toBe(54);
  });

  describe("the worked example: set up on August 15", () => {
    const createdAt = at("2026-08-15T00:00:00.000Z");

    it("owes 0 months on August 20", () => {
      expect(
        computeLeaveAccrualCatchUp(settings({ createdAt }), at("2026-08-20T00:00:00.000Z"))
          .vacationDelta,
      ).toBe(0);
    });

    it("owes 1 month on September 1", () => {
      const result = computeLeaveAccrualCatchUp(
        settings({ createdAt }),
        at("2026-09-01T00:00:00.000Z"),
      );
      expect(result.vacationDelta).toBe(1);
      expect(result.sickDelta).toBe(1.5);
    });

    it("owes 1 more month on October 1 after a September 1 run", () => {
      const result = computeLeaveAccrualCatchUp(
        settings({
          createdAt,
          accrualAnchorAt: createdAt,
          accrualAppliedThrough: at("2026-09-01T00:00:00.000Z"),
        }),
        at("2026-10-01T00:00:00.000Z"),
      );
      expect(result.vacationDelta).toBe(1);
    });

    it("owes 2 months on October 1 when nothing ran in between", () => {
      const result = computeLeaveAccrualCatchUp(
        settings({ createdAt }),
        at("2026-10-01T00:00:00.000Z"),
      );
      expect(result.vacationDelta).toBe(2);
      expect(result.sickDelta).toBe(3);
    });
  });

  it("owes exactly 1 month right after a setup on the last day of a month", () => {
    const result = computeLeaveAccrualCatchUp(
      settings({ createdAt: at("2026-08-31T23:00:00.000Z") }),
      at("2026-09-01T00:00:00.000Z"),
    );
    expect(result.vacationDelta).toBe(1);
  });

  it("finds the month boundaries in the user's time zone, not in UTC", () => {
    // 2026-08-31T22:30Z is already September 1, 01:30 in Jerusalem (UTC+3).
    const result = computeLeaveAccrualCatchUp(
      settings({
        timeZone: "Asia/Jerusalem",
        accrualAnchorAt: at("2026-08-01T00:00:00.000Z"),
        accrualAppliedThrough: at("2026-08-01T00:00:00.000Z"),
      }),
      at("2026-08-31T22:30:00.000Z"),
    );
    expect(result.vacationDelta).toBe(1);
    // September 1, 00:00 in Jerusalem.
    expect(result.accrualAppliedThrough.toISOString()).toBe("2026-08-31T21:00:00.000Z");
  });

  it("rounds to one decimal place", () => {
    const result = computeLeaveAccrualCatchUp(
      settings({
        accrualAnchorAt: at("2026-01-01T00:00:00.000Z"),
        accrualAppliedThrough: at("2026-01-01T00:00:00.000Z"),
        vacationAccrualRate: 0.3,
      }),
      at("2026-04-01T00:00:00.000Z"),
    );
    expect(result.vacationDelta).toBe(0.9);
    expect(result.sickDelta).toBe(4.5);
  });
});

describe("initialAccrual", () => {
  it("anchors at now and counts the current month as applied, in the time zone", () => {
    const now = at("2026-12-19T10:00:00.000Z");
    expect(initialAccrual("Asia/Jerusalem", now)).toEqual({
      accrualAnchorAt: now,
      // December 1, 00:00 in Jerusalem (UTC+2 in winter).
      accrualAppliedThrough: at("2026-11-30T22:00:00.000Z"),
    });
  });

  it("then owes nothing until the 1st of the next month", () => {
    const now = at("2026-12-19T10:00:00.000Z");
    const initial = initialAccrual("Asia/Jerusalem", now);
    const later = (iso: string) =>
      computeLeaveAccrualCatchUp(
        settings({ timeZone: "Asia/Jerusalem", createdAt: now, ...initial }),
        at(iso),
      ).vacationDelta;
    expect(later("2026-12-31T21:59:00.000Z")).toBe(0); // 23:59 on December 31
    expect(later("2026-12-31T22:00:00.000Z")).toBe(1); // 00:00 on January 1
  });
});
