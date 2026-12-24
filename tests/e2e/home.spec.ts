import { SECURITY_HEADERS } from "../../src/config/security-headers";
import { accessibilityViolations, expect, smallTouchTargets, test } from "./fixtures";

test("the home page is in Hebrew, right to left, with the app's name @mobile", async ({
  page,
  signIn,
}) => {
  await signIn();
  await page.goto("/");
  await expect(page).toHaveTitle("myHours");
  await expect(page.locator("html")).toHaveAttribute("lang", "he");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("link", { name: /myHours/ })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "עוד לא התחלת היום" })).toBeVisible();
  await expect(page.getByRole("button", { name: "התחל" })).toBeVisible();
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#334155");
});

for (const path of ["/", "/days", "/summary", "/settings", "/setup", "/login", "/privacy"]) {
  test(`${path} has no accessibility violations @mobile`, async ({ page, signIn }) => {
    if (!["/login", "/privacy"].includes(path)) await signIn({ settings: path !== "/setup" });
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await accessibilityViolations(page)).toEqual([]);
  });

  test(`on a phone, everything tappable on ${path} is at least 44×44 px @mobile`, async ({
    page,
    signIn,
  }) => {
    test.skip(test.info().project.name !== "mobile", "phone only");
    if (!["/login", "/privacy"].includes(path)) await signIn({ settings: path !== "/setup" });
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await smallTouchTargets(page)).toEqual([]);
  });
}

test("every response has the security headers, and no x-powered-by", async ({ request }) => {
  for (const path of ["/login", "/privacy", "/api/health"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    const headers = response.headers();
    for (const { key, value } of SECURITY_HEADERS) {
      expect(headers[key.toLowerCase()], `${path}: ${key}`).toBe(value);
    }
    expect(headers["x-powered-by"], path).toBeUndefined();
  }
});
