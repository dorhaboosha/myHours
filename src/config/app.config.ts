// Non-secret application settings (spec 12). Secrets and the user's email live in
// environment variables (see .env.example). UI text lives in messages/<locale>.json.

/** 0 = Sunday … 6 = Saturday, as in the bot. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type UserConfig = {
  /** Stable id (the member's key). The email comes from env var USER_EMAIL_<KEY in upper case>. */
  key: string;
};

export type AppConfig = {
  locale: string;
  /** BCP 47 tag for date/number formatting and the Chakra (Ark UI) locale. */
  intlLocale: string;
  direction: "rtl" | "ltr";
  /**
   * Time zone for formatting outside the user's data (e.g. before sign-in). "Today" for
   * work hours always comes from the time zone in the user's settings (spec 5.1).
   */
  timeZone: string;
  /** Main brand color: theme, browser toolbar and installed-app color. */
  themeColor: string;
  /** themeColor, darker: hovered buttons. Also 4.5:1 with white text. */
  themeHoverColor: string;
  /** A light tint of themeColor: behind the current tab's icon. themeColor on it is 4.5:1. */
  themeTintColor: string;
  users: readonly UserConfig[];
  /** The first-time setup's defaults and choices, as in the bot (spec 5.1). */
  settings: {
    workdayPresets: Readonly<Record<"sundayToThursday" | "mondayToFriday", readonly Weekday[]>>;
    defaultWorkdays: readonly Weekday[];
    timeZoneChoices: readonly string[];
    defaultTimeZone: string;
    defaultVacationAccrualRate: number;
    defaultSickAccrualRate: number;
  };
  limits: {
    /** Start/end periods on one day, as in the bot (spec 4). */
    maxWorkPeriodsPerDay: number;
  };
};

export const appConfig = {
  locale: "he",
  intlLocale: "he-IL",
  direction: "rtl",
  timeZone: "Asia/Jerusalem",
  // Dark slate, picked in the design conversation (spec 12).
  themeColor: "#334155",
  themeHoverColor: "#1e293b",
  themeTintColor: "#e2e8f0",
  users: [{ key: "dor" }],
  settings: {
    workdayPresets: {
      sundayToThursday: [0, 1, 2, 3, 4],
      mondayToFriday: [1, 2, 3, 4, 5],
    },
    defaultWorkdays: [0, 1, 2, 3, 4],
    timeZoneChoices: ["Asia/Jerusalem", "Europe/London", "Europe/Berlin", "America/New_York"],
    defaultTimeZone: "Asia/Jerusalem",
    defaultVacationAccrualRate: 1,
    defaultSickAccrualRate: 1.5,
  },
  limits: {
    maxWorkPeriodsPerDay: 4,
  },
} as const satisfies AppConfig;

export function getUserConfig(key: string): UserConfig | undefined {
  return appConfig.users.find((user) => user.key === key);
}
