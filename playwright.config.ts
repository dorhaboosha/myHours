import { defineConfig, devices } from "@playwright/test";

// Not 3100, 3200 or 3300: the other apps' end-to-end tests use them, and all of them can
// run at the same time.
const PORT = 3400;
export const E2E_BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: E2E_BASE_URL,
    locale: "he-IL",
    timezoneId: "Asia/Jerusalem",
    trace: "retain-on-failure",
  },
  projects: [
    // The installed Google Chrome (also preinstalled on GitHub's Ubuntu runners),
    // so no browser download is needed.
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
    {
      // Phone-sized; runs only the tests tagged @mobile. The narrowest and shortest iPhone
      // still sold (375×667), in Chrome: what fits there fits on the others.
      name: "mobile",
      use: { ...devices["iPhone SE (3rd gen)"], browserName: "chromium", channel: "chrome" },
      grep: /@mobile/,
    },
  ],
  webServer: {
    // A production build: what Vercel runs, without dev-only overlays.
    command: `npm run build && npx next start -p ${PORT}`,
    url: E2E_BASE_URL,
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
