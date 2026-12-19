import { E2E_BASE_URL } from "../../playwright.config";
import { db, expect, test } from "./fixtures";

// The app under test is a production build, where Better Auth limits sign-in attempts:
// 3 per 10 seconds for each IP address, counted in the database (spec 16).
test("a fourth sign-in attempt within 10 seconds is refused, and counted in the database", async ({
  request,
}) => {
  // A documentation-only address, so no other test shares its count. The Origin header,
  // as a browser sends it: Better Auth refuses a POST without one (CSRF protection).
  const headers = { "x-forwarded-for": "203.0.113.7", origin: E2E_BASE_URL };
  const attempt = () =>
    request.post("/api/auth/sign-in/social", {
      headers,
      data: { provider: "google", callbackURL: "/" },
    });

  for (let i = 0; i < 3; i += 1) expect((await attempt()).status()).toBe(200);
  const refused = await attempt();
  expect(refused.status()).toBe(429);

  const { rows } = await db.query<{ key: string; count: number }>(
    `SELECT key, count FROM rate_limit WHERE key LIKE '%203.0.113.7%'`,
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].count).toBe(3);
});
