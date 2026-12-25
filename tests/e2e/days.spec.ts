import type { Page } from "@playwright/test";
import { localDateOf } from "../../src/lib/clock";
import { formatMonthYear, ltrIsolate } from "../../src/lib/format";
import { accessibilityViolations, db, expect, smallTouchTargets, test } from "./fixtures";

// The days screen (spec 7 and 8): the month, a day's card, and every change to a day.

const ZONE = "Asia/Jerusalem";

/** A day in the database, its periods as local "HH:mm" times in Israel (null while open). */
async function addDay(
  date: string,
  fields: {
    recordType?: string;
    absencePortion?: "FULL" | "HALF";
    creditedMinutes?: number;
    debit?: [field: "VACATION" | "SICK", days: number];
    periods?: [start: string, end: string | null][];
  } = {},
) {
  const periods = fields.periods ?? [];
  const at = (time: string | null) => (time === null ? null : `${date} ${time}`);
  const open = periods.some(([, end]) => end === null);
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO daily_record (id, "memberKey", "workDate", "recordType", "absencePortion",
       "startTime", "endTime", "workedMinutes", "creditedMinutes", "debitedLeaveField",
       "debitedLeaveDays", "updatedAt")
     VALUES (gen_random_uuid(), 'dor', $1, $2, $3,
       $4::timestamp AT TIME ZONE '${ZONE}', $5::timestamp AT TIME ZONE '${ZONE}',
       $6, $7, $8, $9, now())
     RETURNING id`,
    [
      date,
      fields.recordType ?? "WORK",
      fields.absencePortion ?? null,
      at(periods[0]?.[0] ?? null),
      open ? null : at(periods.at(-1)?.[1] ?? null),
      open ? null : 0,
      fields.creditedMinutes ?? 0,
      fields.debit?.[0] ?? null,
      fields.debit?.[1] ?? null,
    ],
  );
  for (const [start, end] of periods) {
    await db.query(
      `INSERT INTO work_period (id, "dailyRecordId", "startTime", "endTime", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2::timestamp AT TIME ZONE '${ZONE}',
         $3::timestamp AT TIME ZONE '${ZONE}', now())`,
      [rows[0].id, at(start), at(end)],
    );
  }
}

async function balances() {
  const { rows } = await db.query<{ vacation: number; sick: number }>(
    `SELECT "vacationBalance" AS vacation, "sickBalance" AS sick FROM work_settings`,
  );
  return rows[0];
}

async function dayRow(date: string) {
  const { rows } = await db.query<{
    recordType: string;
    absencePortion: string | null;
    creditedMinutes: number;
    workedMinutes: number | null;
    periods: number;
  }>(
    `SELECT r."recordType", r."absencePortion", r."creditedMinutes", r."workedMinutes",
       (SELECT count(*)::int FROM work_period p WHERE p."dailyRecordId" = r.id) AS periods
     FROM daily_record r WHERE r."workDate" = $1`,
    [date],
  );
  return rows[0] ?? null;
}

function card(page: Page) {
  return page.getByRole("region").filter({ has: page.getByRole("heading", { level: 2 }) });
}

function periodList(page: Page) {
  return card(page).getByRole("list", { name: "קטעי היום" });
}

function dialog(page: Page) {
  return page.getByRole("dialog");
}

/** Opens a change from the day card's buttons, once React has hydrated the page. */
async function openAction(page: Page, name: string) {
  await card(page).getByRole("button", { name, exact: true }).click();
  await expect(dialog(page)).toBeVisible();
}

async function enterTimes(page: Page, start: string | null, end: string) {
  if (start !== null) await dialog(page).getByLabel("שעת התחלה").fill(start);
  await dialog(page).getByLabel("שעת סיום").fill(end);
  await dialog(page).getByRole("button", { name: "שמירה" }).click();
}

/** Checks a message is showing, then closes it, so it covers nothing on the page. */
async function expectToast(page: Page, ...texts: string[]) {
  const toast = page.getByRole("status").filter({ hasText: texts[0] });
  await expect(toast).toBeVisible();
  for (const text of texts.slice(1)) await expect(toast).toContainText(text);
  await toast.getByRole("button", { name: "סגירה" }).click();
  await expect(toast).toHaveCount(0);
}

test.describe("the days screen", () => {
  test("shows the month, its marks and the chosen day @mobile", async ({ page, signIn }) => {
    await signIn();
    await addDay("2026-12-15", {
      periods: [
        ["08:10", "12:00"],
        ["12:30", "17:20"],
      ],
    });
    await addDay("2026-12-16", {
      recordType: "VACATION",
      absencePortion: "FULL",
      creditedMinutes: 528,
      debit: ["VACATION", 1],
    });
    await page.goto("/days?date=2026-12-15");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("דצמבר 2026");
    await expect(page.getByRole("link", { name: "15 בדצמבר, יום עבודה" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByRole("link", { name: "16 בדצמבר, היעדרות" })).toBeVisible();
    await expect(page.getByRole("link", { name: "17 בדצמבר", exact: true })).toBeVisible();

    await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("יום שלישי, 15 בדצמבר");
    await expect(card(page)).toContainText("יום עבודה");
    await expect(periodList(page).getByRole("listitem")).toHaveText([
      /קטע 1\s*08:10–12:00\s*03:50/,
      /קטע 2\s*12:30–17:20\s*04:50/,
    ]);
    await expect(card(page)).toContainText("עבדת08:40");
    await expect(card(page)).toContainText("נדרש08:48");
    await expect(card(page)).toContainText("יתרה-00:08");
    await expect(card(page).getByRole("button", { name: "עריכת קטע 2" })).toBeVisible();
    await expect(card(page).getByRole("group", { name: "פעולות על היום" })).toContainText(
      "הוספת קטעסימון היעדרות במקוםכל היום כקטע אחד",
    );

    expect(await accessibilityViolations(page)).toEqual([]);
    if (test.info().project.name === "mobile") {
      expect(await smallTouchTargets(page)).toEqual([]);
    }

    // The absence: its credit and its debit, and no periods to edit.
    await page.getByRole("link", { name: "16 בדצמבר, היעדרות" }).click();
    await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("יום רביעי, 16 בדצמבר");
    await expect(card(page)).toContainText("זיכוי על יום חופש: 08:48");
    await expect(card(page)).toContainText("ירד מימי החופש: 1");
    await expect(card(page)).toContainText("יתרה00:00");
    await expect(card(page).getByRole("button", { name: "שינוי ההיעדרות" })).toBeVisible();
    await expect(
      card(page).getByRole("button", { name: "הזנת שעות במקום ההיעדרות" }),
    ).toBeVisible();
  });

  test("opens on today, and the arrows move a month at a time", async ({ page, signIn }) => {
    await signIn();
    const today = localDateOf(new Date(), ZONE);
    const month = today.slice(0, 7);
    await page.goto("/days");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(formatMonthYear(month));
    const todayLink = page.getByRole("link", { name: /, היום$/ });
    await expect(todayLink).toHaveAttribute("aria-current", "page");
    await expect(card(page)).toContainText("אין רישום ליום הזה.");

    await page.getByRole("link", { name: "החודש הבא" }).click();
    await expect(page).toHaveURL(/month=\d{4}-\d{2}$/);
    const next = new URL(page.url()).searchParams.get("month")!;
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(formatMonthYear(next));
    // Another month opens on its first day.
    await expect(page.getByRole("link", { name: /^1 ב/ })).toHaveAttribute("aria-current", "page");

    await page.getByRole("link", { name: "החודש הקודם" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(formatMonthYear(month));
    await expect(todayLink).toHaveAttribute("aria-current", "page");
  });

  test("hours entered on an empty date make a work day", async ({ page, signIn }) => {
    await signIn();
    await page.goto("/days?date=2026-12-10");
    await expect(card(page)).toContainText("אין רישום ליום הזה.");

    await openAction(page, "הזנת שעות");
    await expect(dialog(page)).toContainText("יום חמישי, 10 בדצמבר");
    // Nothing entered: said at the field, and nothing is sent.
    await dialog(page).getByRole("button", { name: "שמירה" }).click();
    await expect(dialog(page).getByText("הזינו שעה.")).toHaveCount(2);

    await enterTimes(page, "16:30", "08:00");
    await expect(dialog(page)).toContainText("שעת הסיום צריכה להיות אחרי שעת ההתחלה.");
    expect(await dayRow("2026-12-10")).toBeNull();

    await enterTimes(page, "08:00", "16:30");
    await expectToast(page, "נשמר.");
    await expect(dialog(page)).toHaveCount(0);
    await expect(periodList(page).getByRole("listitem")).toHaveText([/08:00–16:30\s*08:30/]);
    await expect(card(page)).toContainText("יתרה-00:18");
    await expect(page.getByRole("link", { name: "10 בדצמבר, יום עבודה" })).toBeVisible();
    expect(await dayRow("2026-12-10")).toEqual({
      recordType: "WORK",
      absencePortion: null,
      creditedMinutes: 0,
      workedMinutes: 510,
      periods: 1,
    });
  });

  test("periods are added, edited and deleted, and the last one takes the day @mobile", async ({
    page,
    signIn,
  }) => {
    await signIn();
    await addDay("2026-12-14", { periods: [["08:00", "12:00"]] });
    await page.goto("/days?date=2026-12-14");

    await openAction(page, "הוספת קטע");
    await enterTimes(page, "11:00", "14:00");
    await expect(dialog(page)).toContainText(`הקטע חופף לקטע 1 (${ltrIsolate("08:00–12:00")}).`);
    await enterTimes(page, "12:00", "17:00");
    await expectToast(page, "נשמר.");
    await expect(periodList(page).getByRole("listitem")).toHaveText([/08:00–12:00/, /12:00–17:00/]);

    await card(page).getByRole("button", { name: "עריכת קטע 2" }).click();
    await expect(dialog(page).getByLabel("שעת התחלה")).toHaveValue("12:00");
    await expect(dialog(page).getByLabel("שעת סיום")).toHaveValue("17:00");
    await enterTimes(page, "12:30", "17:00");
    await expectToast(page, "נשמר.");
    await expect(periodList(page).getByRole("listitem")).toHaveText([/08:00–12:00/, /12:30–17:00/]);
    await expect(card(page)).toContainText("עבדת08:30");

    await card(page).getByRole("button", { name: "מחיקת קטע 1" }).click();
    await expect(page.getByRole("alertdialog")).toContainText(
      `למחוק את הקטע ${ltrIsolate("08:00–12:00")}?`,
    );
    await page.getByRole("alertdialog").getByRole("button", { name: "מחיקה" }).click();
    await expectToast(page, "הקטע נמחק.");
    await expect(periodList(page).getByRole("listitem")).toHaveText([/קטע 1\s*12:30–17:00/]);

    await card(page).getByRole("button", { name: "מחיקת קטע 1" }).click();
    await expect(page.getByRole("alertdialog")).toContainText(
      "לא יישארו ביום שעות, ולכן הרישום של היום יימחק.",
    );
    await page.getByRole("alertdialog").getByRole("button", { name: "מחיקה" }).click();
    await expectToast(page, "ולכן הרישום שלו נמחק");
    await expect(card(page)).toContainText("אין רישום ליום הזה.");
    expect(await dayRow("2026-12-14")).toBeNull();
  });

  test("an absence debits its leave, and changing it gives the leave back", async ({
    page,
    signIn,
  }) => {
    await signIn();
    await addDay("2026-12-15", { periods: [["08:00", "12:00"]] });
    await page.goto("/days?date=2026-12-15");

    await openAction(page, "סימון היעדרות במקום");
    await dialog(page).getByRole("button", { name: "שמירה" }).click();
    await expect(dialog(page)).toContainText("בחרו סוג היעדרות.");
    await dialog(page).getByText("יום חופש", { exact: true }).click();
    await expect(dialog(page)).toContainText("כמה מהיום?");
    await dialog(page).getByText("יום מלא").click();
    await expect(dialog(page)).toContainText("השעות של היום יימחקו.");
    await dialog(page).getByRole("button", { name: "שמירה" }).click();
    await expectToast(page, `ירד מימי החופש: 1 (היתרה: ${ltrIsolate("-1")})`);
    await expect(card(page)).toContainText("יום חופש");
    await expect(card(page)).toContainText("זיכוי על יום חופש: 08:48");
    await expect(periodList(page)).toHaveCount(0);
    expect(await balances()).toEqual({ vacation: -1, sick: 0 });

    await openAction(page, "שינוי ההיעדרות");
    await dialog(page).getByText("יום מחלה", { exact: true }).click();
    await dialog(page).getByText("חצי יום").click();
    await dialog(page).getByRole("button", { name: "שמירה" }).click();
    await expectToast(
      page,
      "נשמר.",
      `הוחזר לימי החופש: 1 (היתרה: ${ltrIsolate("0")})`,
      `ירד מימי המחלה: 0.5 (היתרה: ${ltrIsolate("-0.5")})`,
    );
    await expect(card(page)).toContainText("חצי יום מחלה");
    await expect(card(page)).toContainText("אין שעות ביום הזה.");
    expect(await balances()).toEqual({ vacation: 0, sick: -0.5 });

    // The half day takes hours, and the absence stays.
    await openAction(page, "הזנת שעות שעבדתי");
    await expect(dialog(page)).toContainText("חצי היום נשאר.");
    await enterTimes(page, "13:00", "17:30");
    await expectToast(page, "נשמר.");
    await expect(periodList(page).getByRole("listitem")).toHaveText([/13:00–17:30\s*04:30/]);
    await expect(card(page)).toContainText("יתרה+00:06");

    // And turned into a work day, the sick leave comes back.
    await openAction(page, "הפיכה ליום עבודה רגיל");
    await expect(dialog(page)).toContainText("חצי היום יוסר");
    await enterTimes(page, "08:00", "17:00");
    await expectToast(page, `הוחזר לימי המחלה: 0.5 (היתרה: ${ltrIsolate("0")})`);
    await expect(card(page)).toContainText("יום עבודה");
    expect(await balances()).toEqual({ vacation: 0, sick: 0 });
  });

  test("a holiday eve asks about the other half", async ({ page, signIn }) => {
    await signIn();
    await page.goto("/days?date=2026-12-11");
    await openAction(page, "סימון היעדרות");
    await dialog(page).getByText("ערב חג", { exact: true }).click();
    await expect(dialog(page)).toContainText("החברה מכסה חצי מערב החג. מה עם החצי השני?");
    await dialog(page).getByRole("button", { name: "שמירה" }).click();
    await expect(dialog(page)).toContainText("בחרו מה עם החצי השני.");
    await dialog(page).getByText("עבדתי (או אעבוד)").click();
    await dialog(page).getByRole("button", { name: "שמירה" }).click();
    await expectToast(page, "נשמר.");
    await expect(card(page)).toContainText("זיכוי על ערב חג: 04:24");
    expect(await dayRow("2026-12-11")).toMatchObject({
      recordType: "HOLIDAY_EVE",
      absencePortion: "HALF",
      creditedMinutes: 264,
    });
    expect(await balances()).toEqual({ vacation: 0, sick: 0 });
  });

  test("the day left open, from the today screen, is closed here @mobile", async ({
    page,
    signIn,
  }) => {
    await signIn();
    const yesterday = localDateOf(new Date(Date.now() - 24 * 60 * 60_000), ZONE);
    await addDay(yesterday, { periods: [["08:00", null]] });
    await page.goto("/");
    await page.getByRole("link", { name: "לסגירת היום הפתוח" }).click();
    await expect(page).toHaveURL(`/days?date=${yesterday}`);
    await expect(card(page)).toContainText("יום עבודה, פתוח");
    await expect(periodList(page)).toContainText("08:00– עכשיו");
    await expect(card(page).getByRole("button", { name: "עריכת קטע 1" })).toHaveCount(0);

    await openAction(page, "קביעת שעת סיום");
    await expect(dialog(page)).toContainText("הקטע הפתוח התחיל ב-08:00.");
    expect(await accessibilityViolations(page)).toEqual([]);
    if (test.info().project.name === "mobile") {
      expect(await smallTouchTargets(page)).toEqual([]);
    }
    await enterTimes(page, null, "17:00");
    await expectToast(page, "נשמר.");
    await expect(periodList(page).getByRole("listitem")).toHaveText([/08:00–17:00\s*09:00/]);

    await page
      .getByRole("navigation", { name: "ניווט ראשי" })
      .getByRole("link", { name: "היום" })
      .click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("עוד לא התחלת היום");
  });

  test("a change from a card out of date is refused, and the card catches up", async ({
    page,
    signIn,
  }) => {
    await signIn();
    await addDay("2026-12-14", { periods: [["08:00", "12:00"]] });
    await page.goto("/days?date=2026-12-14");
    await card(page).getByRole("button", { name: "מחיקת קטע 1" }).click();
    // Deleted on another device meanwhile.
    await db.query(`DELETE FROM daily_record`);
    await page.getByRole("alertdialog").getByRole("button", { name: "מחיקה" }).click();
    await expectToast(page, "היום השתנה בינתיים");
    await expect(card(page)).toContainText("אין רישום ליום הזה.");
  });

  test("the absence dialog has no accessibility violations @mobile", async ({ page, signIn }) => {
    await signIn();
    await page.goto("/days?date=2026-12-10");
    await openAction(page, "סימון היעדרות");
    await dialog(page).getByText("יום חופש", { exact: true }).click();
    await expect(dialog(page)).toContainText("כמה מהיום?");
    expect(await accessibilityViolations(page)).toEqual([]);
    if (test.info().project.name === "mobile") {
      expect(await smallTouchTargets(page)).toEqual([]);
    }
  });

  test("offline, the changes are off", async ({ page, signIn, context, pageErrors }) => {
    await signIn();
    await page.goto("/days?date=2026-12-10");
    const enter = card(page).getByRole("button", { name: "הזנת שעות", exact: true });
    await expect(enter).toBeEnabled();
    await context.setOffline(true);
    await expect(enter).toBeDisabled();
    await context.setOffline(false);
    await expect(enter).toBeEnabled();
    // The app's checks for the connection fail while offline, as they should.
    const offline = "console: Failed to load resource: net::ERR_INTERNET_DISCONNECTED";
    pageErrors.splice(0, pageErrors.length, ...pageErrors.filter((e) => e !== offline));
  });
});
