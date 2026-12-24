import type { Page } from "@playwright/test";
import { localDateOf } from "../../src/lib/clock";
import { accessibilityViolations, db, expect, smallTouchTargets, test } from "./fixtures";

// The "today" screen (spec 6): start, stop, the live status, and several periods a day.

const ZONE = "Asia/Jerusalem";

/** Today in Israel, the settings' time zone, "YYYY-MM-DD". */
function today() {
  return localDateOf(new Date(), ZONE);
}

/** A day in the database, as the bot or the day editing (step 7) would leave it. */
async function insertDay(
  date: string,
  fields: {
    recordType?: string;
    absencePortion?: "FULL" | "HALF";
    creditedMinutes?: number;
    debit?: [field: "VACATION" | "SICK", days: number];
    /** Periods as [minutes ago it started, minutes ago it ended, or null while open]. */
    periods?: [number, number | null][];
  } = {},
) {
  const periods = fields.periods ?? [];
  const open = periods.some(([, end]) => end === null);
  const worked = periods.reduce((total, [start, end]) => total + (start - (end ?? 0)), 0);
  const first = periods[0]?.[0] ?? null;
  const last = periods.at(-1)?.[1] ?? null;
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO daily_record (id, "memberKey", "workDate", "recordType", "absencePortion",
       "startTime", "expectedEndTime", "endTime", "workedMinutes", "creditedMinutes",
       "debitedLeaveField", "debitedLeaveDays", "updatedAt")
     VALUES (gen_random_uuid(), 'dor', $1, $2, $3,
       now() - make_interval(mins => $4::int),
       CASE WHEN $4::int IS NULL THEN NULL ELSE now() + interval '2 hours' END,
       CASE WHEN $5::boolean OR $4::int IS NULL THEN NULL
         ELSE now() - make_interval(mins => $6::int) END,
       $7, $8, $9, $10, now())
     RETURNING id`,
    [
      date,
      fields.recordType ?? "WORK",
      fields.absencePortion ?? null,
      first,
      open,
      last ?? 0,
      periods.length > 0 ? (open ? null : worked) : fields.recordType ? 0 : null,
      fields.creditedMinutes ?? 0,
      fields.debit?.[0] ?? null,
      fields.debit?.[1] ?? null,
    ],
  );
  for (const [start, end] of periods) {
    await db.query(
      `INSERT INTO work_period (id, "dailyRecordId", "startTime", "endTime", "updatedAt")
       VALUES (gen_random_uuid(), $1, now() - make_interval(mins => $2::int),
         CASE WHEN $3::int IS NULL THEN NULL ELSE now() - make_interval(mins => $3::int) END,
         now())`,
      [rows[0].id, start, end],
    );
  }
}

async function periodCount() {
  const { rows } = await db.query<{ total: number; open: number }>(
    `SELECT count(*)::int AS total, count(*) FILTER (WHERE "endTime" IS NULL)::int AS open
     FROM work_period`,
  );
  return rows[0];
}

function heading(page: Page) {
  return page.getByRole("heading", { level: 1 });
}

function periods(page: Page) {
  return page.getByRole("region", { name: "קטעים היום" });
}

test.describe("the today screen (spec 6)", () => {
  test("start, stop, and another period on the same day @mobile", async ({ page, signIn }) => {
    await signIn();
    await page.goto("/");
    await expect(heading(page)).toHaveText("עוד לא התחלת היום");
    await expect(page.getByText("נדרש היום")).toBeVisible();
    await expect(page.getByText("אם תתחיל עכשיו, סיום ב-")).toBeVisible();
    await expect(page.getByText("מתוך 08:48")).toBeVisible();

    await page.getByRole("button", { name: "התחל" }).click();
    await expect(heading(page)).toHaveText("באמצע יום עבודה");
    await expect(periods(page)).toContainText("קטע 1");
    await expect(periods(page)).toContainText("עכשיו");
    for (const label of ["נשאר", "סיום צפוי", "יתרה"]) {
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }
    expect(await periodCount()).toEqual({ total: 1, open: 1 });

    await page.getByRole("button", { name: "עצור" }).click();
    await expect(heading(page)).toHaveText("סיימת להיום");
    await expect(page.getByText("עבדת", { exact: true })).toBeVisible();
    await expect(page.getByText("אפשר עד 4 קטעים ביום. נשארו 3.")).toBeVisible();
    expect(await periodCount()).toEqual({ total: 1, open: 0 });

    await page.getByRole("button", { name: "התחל קטע נוסף" }).click();
    await expect(heading(page)).toHaveText("באמצע יום עבודה");
    await expect(periods(page)).toContainText("קטע 2");
    expect(await periodCount()).toEqual({ total: 2, open: 1 });
  });

  test("the time worked counts up every minute, without reloading", async ({ page, signIn }) => {
    await signIn();
    await insertDay(today(), { periods: [[30, null]] });
    await page.clock.install();
    await page.goto("/");
    // The row's last number: the open period's minutes so far.
    const open = periods(page).locator('span[dir="ltr"]').last();
    await expect(open).toHaveText(/00:3[01]/);
    await page.clock.fastForward("10:00");
    await expect(open).toHaveText(/00:4[01]/);
  });

  test("with 4 periods today, there is no start @mobile", async ({ page, signIn }) => {
    await signIn();
    await insertDay(today(), {
      periods: [
        [240, 200],
        [190, 150],
        [140, 100],
        [90, 50],
      ],
    });
    await page.goto("/");
    await expect(heading(page)).toHaveText("סיימת להיום");
    await expect(page.getByText(/היום כבר יש 4 קטעים, המקסימום ליום/)).toBeVisible();
    await expect(page.getByRole("button", { name: /התחל/ })).toHaveCount(0);
    expect(await accessibilityViolations(page)).toEqual([]);
  });

  test("on a full-day absence there is no start", async ({ page, signIn }) => {
    await signIn();
    await insertDay(today(), {
      recordType: "HOLIDAY",
      absencePortion: "FULL",
      creditedMinutes: 528,
    });
    await page.goto("/");
    await expect(heading(page)).toHaveText("היום: חג");
    await expect(page.getByText(/ביום של היעדרות מלאה אין שעות לרשום/)).toBeVisible();
    await expect(page.getByRole("button", { name: /התחל/ })).toHaveCount(0);
  });

  test("on a half vacation day, the credit counts and start is offered", async ({
    page,
    signIn,
  }) => {
    await signIn();
    await insertDay(today(), {
      recordType: "VACATION",
      absencePortion: "HALF",
      creditedMinutes: 264,
      debit: ["VACATION", 0.5],
    });
    await page.goto("/");
    await expect(heading(page)).toHaveText("עוד לא התחלת היום");
    await expect(page.getByText("עבדת 00:00, ועוד 04:24 זיכוי על חצי יום חופש")).toBeVisible();
    await expect(page.getByText("04:24", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "התחל" }).click();
    await expect(heading(page)).toHaveText("באמצע יום עבודה");
    const { rows } = await db.query(
      `SELECT "recordType", "creditedMinutes", "debitedLeaveDays" FROM daily_record`,
    );
    expect(rows).toEqual([{ recordType: "VACATION", creditedMinutes: 264, debitedLeaveDays: 0.5 }]);
  });

  test("a period left open on an earlier day comes first @mobile", async ({ page, signIn }) => {
    await signIn();
    const yesterday = localDateOf(new Date(Date.now() - 24 * 60 * 60_000), ZONE);
    await insertDay(yesterday, { periods: [[24 * 60, null]] });
    await page.goto("/");
    await expect(heading(page)).toHaveText("יש יום שעוד פתוח");
    await expect(page.getByText(/עדיין פתוח. כדי להתחיל יום חדש, קודם סגרו אותו/)).toBeVisible();
    await expect(page.getByRole("link", { name: "לסגירת היום הפתוח" })).toHaveAttribute(
      "href",
      `/days?date=${yesterday}`,
    );
    await expect(page.getByRole("button", { name: /התחל/ })).toHaveCount(0);
    expect(await accessibilityViolations(page)).toEqual([]);
  });

  test("a start from a screen out of date is refused, and the screen catches up", async ({
    page,
    signIn,
  }) => {
    await signIn();
    await page.goto("/");
    await expect(heading(page)).toHaveText("עוד לא התחלת היום");
    // Started on another device meanwhile.
    await insertDay(today(), { periods: [[5, null]] });

    await page.getByRole("button", { name: "התחל" }).click();
    await expect(page.getByText("כבר התחלת: יש קטע פתוח.")).toBeVisible();
    await expect(heading(page)).toHaveText("באמצע יום עבודה");
    expect(await periodCount()).toEqual({ total: 1, open: 1 });
  });

  test("a stop from a screen out of date is refused, and the screen catches up", async ({
    page,
    signIn,
  }) => {
    await signIn();
    await insertDay(today(), { periods: [[60, null]] });
    await page.goto("/");
    await expect(heading(page)).toHaveText("באמצע יום עבודה");
    // Stopped on another device meanwhile.
    await db.query(`UPDATE work_period SET "endTime" = now()`);
    await db.query(`UPDATE daily_record SET "endTime" = now(), "workedMinutes" = 60`);

    await page.getByRole("button", { name: "עצור" }).click();
    await expect(page.getByText("כבר עצרת. אפשר להתחיל קטע נוסף.")).toBeVisible();
    await expect(heading(page)).toHaveText("סיימת להיום");
  });

  test("offline, the button is off", async ({ page, signIn, context, pageErrors }) => {
    await signIn();
    await page.goto("/");
    await expect(page.getByRole("button", { name: "התחל" })).toBeEnabled();
    await context.setOffline(true);
    await expect(page.getByRole("button", { name: "התחל" })).toBeDisabled();
    await context.setOffline(false);
    await expect(page.getByRole("button", { name: "התחל" })).toBeEnabled();
    // The app's checks for the connection fail while offline, as they should.
    const offline = "console: Failed to load resource: net::ERR_INTERNET_DISCONNECTED";
    pageErrors.splice(0, pageErrors.length, ...pageErrors.filter((e) => e !== offline));
  });

  for (const [state, setUp] of [
    [
      "working",
      (date: string) =>
        insertDay(date, {
          periods: [
            [200, 100],
            [60, null],
          ],
        }),
    ],
    ["finished", (date: string) => insertDay(date, { periods: [[200, 100]] })],
  ] as const) {
    test(`while ${state}: no accessibility violations, and 44 px targets @mobile`, async ({
      page,
      signIn,
    }) => {
      await signIn();
      await setUp(today());
      await page.goto("/");
      await expect(periods(page)).toBeVisible();
      expect(await accessibilityViolations(page)).toEqual([]);
      if (test.info().project.name === "mobile") {
        expect(await smallTouchTargets(page)).toEqual([]);
      }
    });
  }
});
