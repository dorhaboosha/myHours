import { createHmac, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";
import pg from "pg";
import { E2E_BASE_URL, E2E_ENV } from "../../playwright.config";
import { assertTestDatabase } from "../integration/test-database";

export { expect };

// Plain SQL rather than the app's Prisma client: the generated client is an ES module,
// which Playwright's CommonJS test loader cannot import. One pool per worker process;
// allowExitOnIdle lets the worker exit without an explicit end().
export const db = new pg.Pool({
  connectionString: E2E_ENV.DATABASE_URL,
  max: 2,
  allowExitOnIdle: true,
});

/**
 * Empties every table and adds what the seed creates for sign-in to work: the member.
 * Checks first that this is the test database. TRUNCATE skips the no-delete trigger; a
 * deadlock with a request the last test left running is retried.
 */
export async function resetDatabase() {
  const { rows } = await db.query<{ db: string }>("select current_database() as db");
  assertTestDatabase(rows[0].db);
  for (let attempt = 1; ; attempt += 1) {
    try {
      await db.query(
        `TRUNCATE "work_period", "daily_record", "work_settings", "member",
          "rate_limit", "verification", "account", "session", "user" CASCADE`,
      );
      break;
    } catch (error) {
      const deadlock = (error as { code?: string }).code === "40P01";
      if (!deadlock || attempt === 3) throw error;
    }
  }
  await db.query(`INSERT INTO member (key) VALUES ('dor')`);
}

/** The value of a Better Auth session cookie: the token, signed with the app secret. */
function signedCookieValue(token: string) {
  const signature = createHmac("sha256", E2E_ENV.BETTER_AUTH_SECRET).update(token).digest("base64");
  return encodeURIComponent(`${token}.${signature}`);
}

/**
 * Settings as the first-time setup saves them with the bot's defaults: 8:48 a day,
 * Sunday to Thursday, Israel, 1 and 1.5 days a month, the accrual starting this month.
 */
export async function createSettings() {
  await db.query(
    `INSERT INTO work_settings ("memberKey", "dailyRequiredMinutes", "timeZone", workdays,
       "vacationAccrualRate", "sickAccrualRate", "accrualAnchorAt", "accrualAppliedThrough",
       "updatedAt")
     VALUES ('dor', 528, 'Asia/Jerusalem', '{0,1,2,3,4}', 1, 1.5, now(),
       date_trunc('month', now() AT TIME ZONE 'Asia/Jerusalem') AT TIME ZONE 'Asia/Jerusalem',
       now())`,
  );
}

/**
 * Signs the page in as Dor without going through Google: creates the user and a
 * session in the test database, and sets the session cookie in the browser. With
 * `settings` (the default), past the first-time setup too.
 */
async function signIn(page: Page, { settings = true }: SignInOptions = {}) {
  if (settings) await createSettings();
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO "user" (id, name, email, "emailVerified", "configKey", "updatedAt")
     VALUES ($1, 'Dor', $2, true, 'dor', now())
     ON CONFLICT ("configKey") DO UPDATE SET email = EXCLUDED.email
     RETURNING id`,
    [randomUUID(), E2E_ENV.USER_EMAIL_DOR],
  );
  const userId = rows[0].id;
  const token = randomUUID().replaceAll("-", "");
  await db.query(
    `INSERT INTO session (id, token, "userId", "expiresAt", "updatedAt")
     VALUES ($1, $2, $3, now() + interval '1 hour', now())`,
    [randomUUID(), token, userId],
  );
  await page
    .context()
    .addCookies([
      { name: "better-auth.session_token", value: signedCookieValue(token), url: E2E_BASE_URL },
    ]);
  return { id: userId };
}

type SignInOptions = { settings?: boolean };

type Fixtures = {
  /** Every test starts with a clean database: the member only. */
  cleanDatabase: void;
  /** Browser errors collected during the test; the test fails if any remain. */
  pageErrors: string[];
  signIn: (options?: SignInOptions) => ReturnType<typeof signIn>;
};

// Fixtures rather than beforeEach/afterAll hooks here: hooks declared in a shared
// module only attach to the first test file that imports it.
export const test = base.extend<Fixtures>({
  cleanDatabase: [
    async ({}, use) => {
      await resetDatabase();
      await use();
    },
    { auto: true },
  ],
  signIn: async ({ page }, use) => {
    await use((options) => signIn(page, options));
  },
  pageErrors: [
    async ({ page }, use) => {
      // Each entry says where it came from, so a test can drop an expected console line
      // without hiding an uncaught exception that happens to have the same words.
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(`console: ${message.text()}`);
      });
      await use(errors);
      // Hydration mismatches and other runtime errors fail the test.
      expect(errors, "browser errors during the test").toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Removes the console line the browser logs for a response with this HTTP status, for a
 * test that makes a request fail on purpose. Uncaught exceptions stay, whatever they say.
 */
export function dropFailedResponseLogs(pageErrors: string[], status: number) {
  const expected = `console: Failed to load resource: the server responded with a status of ${status}`;
  pageErrors.splice(
    0,
    pageErrors.length,
    ...pageErrors.filter((error) => !error.startsWith(expected)),
  );
}

/** Waits for finite animations (dialogs fading or growing in) to end. */
async function animationsFinished(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
}

/**
 * Accessibility violations on the current page (axe-core, WCAG 2.1 A and AA, spec 12).
 * They catch contrast, names, labels and ARIA mistakes.
 */
export async function accessibilityViolations(page: Page) {
  // Half-transparent text in the middle of a fade fails contrast.
  await animationsFinished(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return results.violations.map((violation) => ({
    rule: violation.id,
    impact: violation.impact,
    help: violation.help,
    nodes: violation.nodes.slice(0, 5).map((node) => ({
      target: node.target.join(" "),
      html: node.html,
      failure: node.failureSummary,
    })),
  }));
}

/** Minimum size of anything tappable on a phone (spec 12). */
export const MIN_TOUCH_TARGET = 44;

/**
 * The controls smaller than 44×44 px on the page, or in the dialog open on it. A
 * checkbox or radio counts with its label; links inside a paragraph (WCAG's inline
 * exception) are skipped. Run it in the phone-sized project.
 */
export async function smallTouchTargets(page: Page) {
  await animationsFinished(page);
  return page.evaluate((min) => {
    const controls =
      'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitem"], [role="option"]';
    // Only an open dialog: Chakra can keep a closed one in the page, hidden.
    const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]');
    const scope = [...dialogs].find((dialog) => dialog.checkVisibility()) ?? document.body;
    const seen = new Set<Element>();
    const small: string[] = [];
    for (const control of scope.querySelectorAll(controls)) {
      const target = control.closest("label") ?? control;
      if (seen.has(target)) continue;
      seen.add(target);
      // WCAG's inline exception covers only links inside a sentence, not other controls.
      if (target.matches('a[href], [role="link"]') && target.closest("p")) continue;
      const box = target.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (Math.round(box.width) < min || Math.round(box.height) < min) {
        const name = control.getAttribute("aria-label") ?? target.textContent ?? "";
        small.push(
          `${target.tagName.toLowerCase()} "${name.trim().slice(0, 30)}" ${Math.round(box.width)}×${Math.round(box.height)}`,
        );
      }
    }
    return small;
  }, MIN_TOUCH_TARGET);
}
