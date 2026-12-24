import { describe, expect, it } from "vitest";
import { formatClockTime, localDateOf } from "./clock";
import { utcToLocalDate, utcToLocalTime } from "./dates";

// The browser's clock (Intl) must say what the server's (Temporal) says.

const ZONES = ["Asia/Jerusalem", "Europe/London", "America/New_York", "Asia/Kolkata"];

describe("formatClockTime and localDateOf", () => {
  it.each(ZONES)("match Temporal every 15 minutes of 2026, DST changes included: %s", (zone) => {
    const start = Date.UTC(2026, 0, 1);
    const end = Date.UTC(2027, 0, 1);
    for (let t = start; t < end; t += 15 * 60_000) {
      const moment = new Date(t);
      if (formatClockTime(moment, zone) !== utcToLocalTime(moment, zone)) {
        expect(formatClockTime(moment, zone), moment.toISOString()).toBe(
          utcToLocalTime(moment, zone),
        );
      }
      if (localDateOf(moment, zone) !== utcToLocalDate(moment, zone)) {
        expect(localDateOf(moment, zone), moment.toISOString()).toBe(utcToLocalDate(moment, zone));
      }
    }
  });

  it("shows midnight as 00:00, not 24:00", () => {
    expect(formatClockTime(new Date("2026-12-23T22:00:00Z"), "Asia/Jerusalem")).toBe("00:00");
    expect(localDateOf(new Date("2026-12-23T22:00:00Z"), "Asia/Jerusalem")).toBe("2026-12-24");
  });
});
