import { SECURITY_HEADERS } from "../../src/config/security-headers";
import { accessibilityViolations, expect, smallTouchTargets, test } from "./fixtures";

test("the home page is in Hebrew, right to left, with the app's name @mobile", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("myHours");
  await expect(page.locator("html")).toHaveAttribute("lang", "he");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { level: 1, name: "myHours" })).toBeVisible();
  await expect(page.getByText("האפליקציה בבנייה")).toBeVisible();
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#475569");
});

test("the home page has no accessibility violations @mobile", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);
});

test("on a phone, everything tappable is at least 44×44 px @mobile", async ({ page }) => {
  test.skip(test.info().project.name !== "mobile", "phone only");
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await smallTouchTargets(page)).toEqual([]);
});

test("every response has the security headers, and no x-powered-by", async ({ request }) => {
  const response = await request.get("/");
  expect(response.status()).toBe(200);
  const headers = response.headers();
  for (const { key, value } of SECURITY_HEADERS) {
    expect(headers[key.toLowerCase()], key).toBe(value);
  }
  expect(headers["x-powered-by"]).toBeUndefined();
});
