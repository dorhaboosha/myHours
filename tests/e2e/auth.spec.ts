import { E2E_BASE_URL } from "../../playwright.config";
import { db, dropFailedResponseLogs, expect, test } from "./fixtures";

const SIGNED_IN_TEXT = "כאן יהיו כפתור ההתחלה והעצירה";

test.describe("signed out", () => {
  test("app pages redirect to the Hebrew, right-to-left login page @mobile", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "he");
    await expect(page).toHaveTitle("myHours");
    await expect(page.getByRole("heading", { name: /ברוכים הבאים ל-myHours/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "התחברות עם Google" })).toBeVisible();
  });

  test("the login page says what the site is and that Google handles the password", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page.getByText("מעקב אחרי שעות העבודה של דור", { exact: false })).toBeVisible();
    await expect(
      page.getByText("האתר הזה לא מבקש ולא שומר סיסמאות", { exact: false }),
    ).toBeVisible();
  });

  test("the privacy policy is public and linked from the login page", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: "מדיניות פרטיות" }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole("heading", { level: 1, name: "מדיניות פרטיות" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "איזה מידע נשמר" })).toBeVisible();
    await page.getByRole("link", { name: "חזרה לדף הכניסה" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  for (const [code, message] of [
    ["not_allowed", "החשבון הזה אינו מורשה להיכנס ל-myHours."],
    [
      "email_not_verified",
      "כתובת האימייל של החשבון הזה לא אומתה ב-Google, ולכן אי אפשר להיכנס איתו.",
    ],
    ["something_else", "ההתחברות נכשלה. נסו שוב."],
    // A key every object inherits is still an unknown error.
    ["constructor", "ההתחברות נכשלה. נסו שוב."],
    ["toString", "ההתחברות נכשלה. נסו שוב."],
  ]) {
    test(`shows the right message for ?error=${code}`, async ({ page }) => {
      await page.goto(`/login?error=${code}`);
      // Scoped to the page content: Next.js's route announcer is also role="alert".
      await expect(page.getByRole("main").getByRole("alert")).toHaveText(message);
    });
  }

  test("shows no error without ?error", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "התחברות עם Google" })).toBeVisible();
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  });

  test("a forged session cookie does not get in", async ({ page, context }) => {
    await context.addCookies([
      { name: "better-auth.session_token", value: "forged.value", url: E2E_BASE_URL },
    ]);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText(SIGNED_IN_TEXT)).toHaveCount(0);
  });

  test("the Google button starts sign-in at Google", async ({ page }) => {
    await page.goto("/login");
    // Stop at Google: only check that the app sent the browser there with our callback.
    let googleUrl: URL | undefined;
    await page.route("https://accounts.google.com/**", (route) => {
      googleUrl = new URL(route.request().url());
      return route.abort();
    });
    // Retried: a click before React has hydrated the button does nothing. Once a click
    // has worked, the page is on its way to Google and the button is gone.
    await expect(async () => {
      if (!googleUrl) {
        await page.getByRole("button", { name: "התחברות עם Google" }).click({ timeout: 1000 });
      }
      await expect.poll(() => googleUrl, { timeout: 3000 }).toBeDefined();
    }).toPass();
    expect(googleUrl!.searchParams.get("redirect_uri")).toBe(
      `${E2E_BASE_URL}/api/auth/callback/google`,
    );
    expect(googleUrl!.searchParams.get("scope")?.split(" ").sort()).toEqual([
      "email",
      "openid",
      "profile",
    ]);
  });

  test("when sign-in can't start, the button works again and says so", async ({
    page,
    pageErrors,
  }) => {
    await page.route("**/api/auth/sign-in/social", (route) => route.fulfill({ status: 500 }));
    await page.goto("/login");
    const button = page.getByRole("button", { name: "התחברות עם Google" });
    // Retried: a click before React has hydrated the button does nothing.
    await expect(async () => {
      const request = page.waitForRequest("**/api/auth/sign-in/social", { timeout: 1000 });
      await button.click({ timeout: 1000 });
      await request;
    }).toPass();

    await expect(page.getByRole("main").getByRole("alert")).toHaveText("ההתחברות נכשלה. נסו שוב.");
    await expect(button).toBeEnabled();
    await expect(page).toHaveURL(/\/login$/);
    // The browser logs the simulated 500; that error is the point of this test.
    dropFailedResponseLogs(pageErrors, 500);
  });
});

test.describe("signed in", () => {
  test("shows the home page, and sign out in the settings @mobile", async ({ page, signIn }) => {
    await signIn();
    await page.goto("/");
    await expect(page.getByRole("main")).toContainText(SIGNED_IN_TEXT);
    await page.goto("/settings");
    await expect(page.getByRole("button", { name: "התנתקות" })).toBeVisible();
  });

  test("the login page sends a signed-in user home", async ({ page, signIn }) => {
    await signIn();
    await page.goto("/login");
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(page.getByRole("main")).toContainText(SIGNED_IN_TEXT);
  });

  test("a user whose email is no longer allowed is signed out", async ({ page, signIn }) => {
    await signIn();
    // The stored email no longer matches USER_EMAIL_DOR, as after changing the env var.
    await db.query(`UPDATE "user" SET email = 'old-address@e2e.test' WHERE "configKey" = 'dor'`);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("the app extends the session and its cookie to 30 days from now (spec 3)", async ({
    page,
    signIn,
  }) => {
    // The fixture's session expires in an hour, and its cookie has no expiry: due for
    // a refresh.
    const { id: userId } = await signIn();
    const refreshed = page.waitForResponse(
      (response) => response.url().includes("/api/auth/get-session") && response.ok(),
    );
    await page.goto("/");
    await refreshed;

    const inThirtyDays = Date.now() / 1000 + 30 * 86_400;
    const cookie = (await page.context().cookies()).find(
      (c) => c.name === "better-auth.session_token",
    );
    expect(cookie?.expires).toBeGreaterThan(inThirtyDays - 3600);
    expect(cookie?.expires).toBeLessThan(inThirtyDays + 3600);

    const { rows } = await db.query<{ expiresAt: Date }>(
      `SELECT "expiresAt" FROM session WHERE "userId" = $1`,
      [userId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].expiresAt.getTime() / 1000).toBeGreaterThan(inThirtyDays - 3600);
  });

  test("sign out ends the session", async ({ page, browser, signIn }) => {
    await signIn();
    await page.goto("/settings");
    const cookiesBefore = await page.context().cookies();
    // Retried: a click before React has hydrated the button does nothing. Never clicks
    // again once on the way to /login (on a slow machine that can take a while).
    await expect(async () => {
      if (!page.url().endsWith("/login")) {
        await page.getByRole("button", { name: "התנתקות" }).click({ timeout: 1000 });
      }
      await expect(page).toHaveURL(/\/login$/, { timeout: 2000 });
    }).toPass();

    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);

    // The server revoked the session too: the old cookie, replayed, no longer gets in.
    const replay = await browser.newContext({ baseURL: E2E_BASE_URL });
    try {
      await replay.addCookies(cookiesBefore);
      const replayPage = await replay.newPage();
      await replayPage.goto("/");
      await expect(replayPage).toHaveURL(/\/login$/);
    } finally {
      await replay.close();
    }
  });

  test("a failed sign out stays signed in, and can be tried again", async ({
    page,
    pageErrors,
    signIn,
  }) => {
    await signIn();
    await page.route("**/api/auth/sign-out", (route) => route.fulfill({ status: 500 }));
    await page.goto("/settings");
    let leftForLogin = false;
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.url().includes("/login")) leftForLogin = true;
    });
    const signOut = page.getByRole("button", { name: "התנתקות" });
    // Retried, as above: a click before React has hydrated the button does nothing.
    await expect(async () => {
      const request = page.waitForRequest("**/api/auth/sign-out", { timeout: 1000 });
      await signOut.click({ timeout: 1000 });
      await request;
    }).toPass();

    await expect(signOut).toBeEnabled();
    expect(leftForLogin).toBe(false);
    await expect(page.getByRole("heading", { level: 1, name: "הגדרות" })).toBeVisible();

    // Once the server answers again, trying again signs out.
    await page.unroute("**/api/auth/sign-out");
    await signOut.click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);

    // The browser logs the simulated 500; that error is the point of this test.
    dropFailedResponseLogs(pageErrors, 500);
  });
});
