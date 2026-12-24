import type { Page } from "@playwright/test";
import { localDateOf } from "../../src/lib/clock";
import { formatMonthYear } from "../../src/lib/format";
import { accessibilityViolations, db, expect, smallTouchTargets, test } from "./fixtures";

type SettingsRow = {
  dailyRequiredMinutes: number;
  cholHamoedRequiredMinutes: number | null;
  workdays: number[];
  timeZone: string;
  vacationAccrualRate: number;
  sickAccrualRate: number;
  vacationBalance: number;
  sickBalance: number;
};

async function savedSettings(): Promise<SettingsRow | undefined> {
  const { rows } = await db.query<SettingsRow>(
    `SELECT "dailyRequiredMinutes", "cholHamoedRequiredMinutes", workdays, "timeZone",
       "vacationAccrualRate", "sickAccrualRate", "vacationBalance", "sickBalance"
     FROM work_settings WHERE "memberKey" = 'dor'`,
  );
  return rows[0];
}

/** Clicks until React has hydrated and the click took effect. */
async function clickUntil(page: Page, click: () => Promise<unknown>, done: () => Promise<void>) {
  await expect(async () => {
    await click();
    await done();
  }).toPass();
}

test.describe("first-time setup (spec 5.2)", () => {
  test("is where a signed-in user without settings lands, and saves them @mobile", async ({
    page,
    signIn,
  }) => {
    await signIn({ settings: false });
    await page.goto("/");
    await expect(page).toHaveURL(/\/setup$/);
    await expect(page.getByRole("heading", { level: 1, name: "הגדרה ראשונית" })).toBeVisible();

    // Monday to Friday, from the shortcut (which works once React has hydrated the form,
    // so what is typed next stays); the rates keep their defaults.
    await clickUntil(
      page,
      () => page.getByRole("button", { name: "ב׳–ו׳" }).click(),
      () => expect(page.getByRole("checkbox", { name: "שישי" })).toBeChecked({ timeout: 500 }),
    );
    await page.getByLabel("שעות עבודה ביום").fill("8.8");
    await expect(page.getByRole("checkbox", { name: "ראשון" })).not.toBeChecked();
    await expect(page.getByLabel("ימי חופש שנצברים בכל חודש")).toHaveValue("1");
    await page.getByRole("button", { name: "שמירה והמשך" }).click();

    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(page.getByRole("heading", { level: 1, name: "עוד לא התחלת היום" })).toBeVisible();
    // Saving went through: no "can't reach the server" notice, not even for a moment.
    expect(await page.getByTestId("connection-notice").count()).toBe(0);
    expect(await savedSettings()).toEqual({
      dailyRequiredMinutes: 528,
      cholHamoedRequiredMinutes: null,
      workdays: [1, 2, 3, 4, 5],
      timeZone: "Asia/Jerusalem",
      vacationAccrualRate: 1,
      sickAccrualRate: 1.5,
      vacationBalance: 0,
      sickBalance: 0,
    });

    // Not shown again.
    await page.goto("/setup");
    await expect(page).toHaveURL((url) => url.pathname === "/");
  });

  test("comes first wherever the app is opened", async ({ page, signIn }) => {
    await signIn({ settings: false });
    for (const path of ["/", "/days", "/summary", "/settings"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/setup$/);
    }
  });

  test("says what is wrong with each field, and saves nothing", async ({ page, signIn }) => {
    await signIn({ settings: false });
    await page.goto("/setup");
    // Monday to Friday first: the shortcut works once React has hydrated the form.
    await clickUntil(
      page,
      () => page.getByRole("button", { name: "ב׳–ו׳" }).click(),
      () => expect(page.getByRole("checkbox", { name: "שישי" })).toBeChecked({ timeout: 500 }),
    );
    // Then no workday left. The box shows the day's letter; its checkbox is hidden inside.
    for (const day of ["שני", "שלישי", "רביעי", "חמישי", "שישי"]) {
      await page.locator("label", { has: page.getByRole("checkbox", { name: day }) }).click();
      await expect(page.getByRole("checkbox", { name: day })).not.toBeChecked();
    }
    await page.getByLabel("ימי מחלה שנצברים בכל חודש").fill("-1");
    await page.getByRole("button", { name: "שמירה והמשך" }).click();

    await expect(page.getByText("צריך מספר שעות גדול מ-0 ועד 24")).toBeVisible();
    await expect(page.getByText("צריך לבחור לפחות יום עבודה אחד.")).toBeVisible();
    await expect(page.getByText("צריך מספר, 0 ומעלה.")).toBeVisible();
    await expect(page).toHaveURL(/\/setup$/);
    expect(await savedSettings()).toBeUndefined();
  });

  test("takes a time zone that is not on the list", async ({ page, signIn }) => {
    await signIn({ settings: false });
    await page.goto("/setup");
    // Works once React has hydrated the form, so what is typed next stays.
    await clickUntil(
      page,
      () => page.getByLabel("אזור זמן", { exact: true }).selectOption("other"),
      () => expect(page.getByLabel("שם אזור הזמן")).toBeVisible({ timeout: 500 }),
    );
    await page.getByLabel("שעות עבודה ביום").fill("9");
    await page.getByLabel("שם אזור הזמן").fill("Mars/Olympus");
    await page.getByRole("button", { name: "שמירה והמשך" }).click();
    await expect(page.getByText("זה לא שם של אזור זמן.")).toBeVisible();

    await page.getByLabel("שם אזור הזמן").fill("Asia/Tokyo");
    await page.getByRole("button", { name: "שמירה והמשך" }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    expect((await savedSettings())?.timeZone).toBe("Asia/Tokyo");
  });
});

test.describe("the frame (spec 12)", () => {
  test("three tabs, the current one marked, and the settings behind the gear @mobile", async ({
    page,
    signIn,
  }) => {
    await signIn();
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "ניווט ראשי" });
    await expect(nav.getByRole("link")).toHaveText(["היום", "ימים", "סיכומים"]);
    await expect(nav.getByRole("link", { name: "היום" })).toHaveAttribute("aria-current", "page");

    for (const [tab, heading, path] of [
      // The days screen's title is the month it shows, today's.
      ["ימים", formatMonthYear(localDateOf(new Date(), "Asia/Jerusalem").slice(0, 7)), "/days"],
      ["סיכומים", "סיכומים", "/summary"],
      ["היום", "עוד לא התחלת היום", "/"],
    ] as const) {
      await nav.getByRole("link", { name: tab }).click();
      await expect(page).toHaveURL((url) => url.pathname === path);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      await expect(nav.getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
    }

    await page.getByRole("link", { name: "הגדרות" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { level: 1, name: "הגדרות" })).toBeVisible();
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(0);
  });
});

test.describe("settings (spec 5.3)", () => {
  test("shows every field, as the bot's /settings does @mobile", async ({ page, signIn }) => {
    await signIn();
    await page.goto("/settings");
    const main = page.getByRole("main");
    for (const text of ["08:48", "כמו ביום רגיל", "א׳, ב׳, ג׳, ד׳, ה׳", "ישראל (ירושלים)", "1.5"]) {
      await expect(main.getByText(text, { exact: true })).toBeVisible();
    }
  });

  test("changes one field at a time, with the bot's checks @mobile", async ({ page, signIn }) => {
    await signIn();
    await page.goto("/settings");

    const edit = (field: string) => page.getByRole("button", { name: `עריכה: ${field}` });
    const dialog = page.getByRole("dialog");

    await clickUntil(
      page,
      () => edit("שעות עבודה ביום").click(),
      () => expect(dialog).toBeVisible({ timeout: 500 }),
    );
    const input = dialog.getByLabel("שעות עבודה ביום");
    await expect(input).toHaveValue("8.8");
    await input.fill("0");
    await dialog.getByRole("button", { name: "שמירה" }).click();
    await expect(dialog.getByText("צריך מספר שעות גדול מ-0 ועד 24")).toBeVisible();
    expect((await savedSettings())?.dailyRequiredMinutes).toBe(528);

    await input.fill("540");
    await dialog.getByRole("button", { name: "שמירה" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("נשמר")).toBeVisible();
    await expect(page.getByRole("main").getByText("09:00", { exact: true })).toBeVisible();

    await edit("יתרת ימי חופש").click();
    await dialog.getByLabel("יתרת ימי חופש").fill("1.25");
    await dialog.getByRole("button", { name: "שמירה" }).click();
    await expect(dialog.getByText("צריך מספר שהוא כפולה של 0.5")).toBeVisible();
    await dialog.getByLabel("יתרת ימי חופש").fill("-1.5");
    await dialog.getByRole("button", { name: "שמירה" }).click();
    await expect(dialog).toBeHidden();

    await edit("ימי עבודה").click();
    await dialog.getByRole("button", { name: "ב׳–ו׳" }).click();
    await dialog.getByRole("button", { name: "שמירה" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("ב׳, ג׳, ד׳, ה׳, ו׳", { exact: true })).toBeVisible();

    await edit("שעות עבודה בחול המועד").click();
    await dialog.getByLabel("שעות עבודה בחול המועד").fill("6");
    await dialog.getByRole("button", { name: "שמירה" }).click();
    await expect(dialog).toBeHidden();

    expect(await savedSettings()).toEqual({
      dailyRequiredMinutes: 540,
      cholHamoedRequiredMinutes: 360,
      workdays: [1, 2, 3, 4, 5],
      timeZone: "Asia/Jerusalem",
      vacationAccrualRate: 1,
      sickAccrualRate: 1.5,
      vacationBalance: -1.5,
      sickBalance: 0,
    });
  });

  test("shows the balances with the monthly days caught up, as /balance (spec 9)", async ({
    page,
    signIn,
  }) => {
    await signIn();
    // Last applied two months ago: two months of days are owed.
    await db.query(
      `UPDATE work_settings SET "vacationBalance" = 3, "accrualAppliedThrough" =
         date_trunc('month', (now() AT TIME ZONE 'Asia/Jerusalem') - interval '2 months')
           AT TIME ZONE 'Asia/Jerusalem'`,
    );
    await page.goto("/settings");
    await expect(page.getByRole("main").getByText("5", { exact: true })).toBeVisible();
    expect(await savedSettings()).toMatchObject({ vacationBalance: 5, sickBalance: 3 });
  });

  test("the edit dialog has no accessibility violations, and is easy to tap @mobile", async ({
    page,
    signIn,
  }) => {
    await signIn();
    await page.goto("/settings");
    await clickUntil(
      page,
      () => page.getByRole("button", { name: "עריכה: ימי עבודה" }).click(),
      () => expect(page.getByRole("dialog")).toBeVisible({ timeout: 500 }),
    );
    expect(await accessibilityViolations(page)).toEqual([]);
    if (test.info().project.name === "mobile") expect(await smallTouchTargets(page)).toEqual([]);
  });
});
