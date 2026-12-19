import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";

export { expect };

type Fixtures = {
  /** Browser errors collected during the test; the test fails if any remain. */
  pageErrors: string[];
};

// Fixtures rather than beforeEach/afterAll hooks here: hooks declared in a shared
// module only attach to the first test file that imports it.
export const test = base.extend<Fixtures>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await use(errors);
      // Hydration mismatches and other runtime errors fail the test.
      expect(errors, "browser errors during the test").toEqual([]);
    },
    { auto: true },
  ],
});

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
