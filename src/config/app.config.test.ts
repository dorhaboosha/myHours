import { describe, expect, it } from "vitest";
import { appConfig, getUserConfig } from "./app.config";
import { contrastRatio } from "./contrast";

const WHITE = "#ffffff";

describe("users", () => {
  it("is only Dor, with a key that works in env var names", () => {
    expect(appConfig.users.map((user) => user.key)).toEqual(["dor"]);
    for (const user of appConfig.users) expect(user.key).toMatch(/^[a-z]+$/);
  });

  it("are found by key", () => {
    expect(getUserConfig("dor")?.key).toBe("dor");
    expect(getUserConfig("nobody")).toBeUndefined();
  });
});

describe("theme color", () => {
  it("is not the color of another app in the family (spec 12)", () => {
    const taken = ["#0f766e", "#4338ca", "#b45309"];
    expect(taken).not.toContain(appConfig.themeColor.toLowerCase());
  });

  it("is readable with white text (4.5:1), also when hovered", () => {
    expect(contrastRatio(appConfig.themeColor, WHITE)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(appConfig.themeHoverColor, WHITE)).toBeGreaterThanOrEqual(4.5);
  });

  it("is readable on its tint, behind the current tab (4.5:1)", () => {
    expect(contrastRatio(appConfig.themeColor, appConfig.themeTintColor)).toBeGreaterThanOrEqual(
      4.5,
    );
  });
});

describe("settings defaults", () => {
  // The same defaults and choices as the bot's /setup (spec 5.1).
  it("match the bot", () => {
    expect(appConfig.settings).toEqual({
      workdayPresets: {
        sundayToThursday: [0, 1, 2, 3, 4],
        mondayToFriday: [1, 2, 3, 4, 5],
      },
      defaultWorkdays: [0, 1, 2, 3, 4],
      timeZoneChoices: ["Asia/Jerusalem", "Europe/London", "Europe/Berlin", "America/New_York"],
      defaultTimeZone: "Asia/Jerusalem",
      defaultVacationAccrualRate: 1,
      defaultSickAccrualRate: 1.5,
    });
  });

  it("offer only real IANA time zones, the default among them", () => {
    for (const zone of appConfig.settings.timeZoneChoices) {
      expect(() => new Intl.DateTimeFormat("en", { timeZone: zone }), zone).not.toThrow();
    }
    expect(appConfig.settings.timeZoneChoices).toContain(appConfig.settings.defaultTimeZone);
  });
});

describe("limits", () => {
  it("match the bot (spec 4)", () => {
    expect(appConfig.limits).toEqual({ maxWorkPeriodsPerDay: 4 });
  });
});
