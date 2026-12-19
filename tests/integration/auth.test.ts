import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  EMAIL_NOT_VERIFIED,
  NOT_ALLOWED,
  assignConfigKey,
  rejectUnlistedOrUnverified,
  rejectUnlistedSessionUser,
} from "@/modules/auth/hooks";
import { createMember, createSession, createSettings, createUser, resetDatabase } from "./helpers";

vi.stubEnv("USER_EMAIL_DOR", "dor@example.com");

beforeEach(resetDatabase);

afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

describe("rejectUnlistedOrUnverified", () => {
  it("allows the configured email when Google verified it", () => {
    expect(
      rejectUnlistedOrUnverified({ user: { email: "dor@example.com", emailVerified: true } }),
    ).toBeUndefined();
    expect(
      rejectUnlistedOrUnverified({ user: { email: " Dor@Example.com", emailVerified: true } }),
    ).toBeUndefined();
  });

  it("rejects the allowed email when Google did not verify it", () => {
    for (const emailVerified of [false, undefined, "true"]) {
      expect(
        rejectUnlistedOrUnverified({ user: { email: "dor@example.com", emailVerified } }),
      ).toEqual({ error: EMAIL_NOT_VERIFIED });
    }
  });

  it("rejects any other email, or a missing one, verified or not", () => {
    expect(
      rejectUnlistedOrUnverified({ user: { email: "stranger@example.com", emailVerified: true } }),
    ).toEqual({ error: NOT_ALLOWED });
    expect(rejectUnlistedOrUnverified({ user: { emailVerified: true } })).toEqual({
      error: NOT_ALLOWED,
    });
  });
});

describe("assignConfigKey", () => {
  it("adds the user key to a new user", async () => {
    expect(await assignConfigKey({ email: "dor@example.com", name: "Dor" })).toEqual({
      data: { email: "dor@example.com", name: "Dor", configKey: "dor" },
    });
  });

  it("blocks creating a user that is not on the allowlist", async () => {
    expect(await assignConfigKey({ email: "stranger@example.com" })).toBe(false);
  });

  it("frees the key from the old account after USER_EMAIL_DOR changed", async () => {
    // USER_EMAIL_DOR used to be another Google account, which still holds the key.
    const old = await createUser("dor", "dor-old@example.com");
    await createSession(old.id);

    expect(await assignConfigKey({ email: "Dor@Example.com" })).toMatchObject({
      data: { configKey: "dor" },
    });
    expect(await prisma.user.findUnique({ where: { id: old.id } })).toBeNull();
    expect(await prisma.session.count()).toBe(0);

    // The new account can now take the key.
    await expect(createUser("dor", "dor@example.com")).resolves.toBeTruthy();
  });

  it("keeps the user that already has the allowed email", async () => {
    const dor = await createUser("dor", "dor@example.com");
    await assignConfigKey({ email: "dor@example.com" });
    expect(await prisma.user.findUnique({ where: { id: dor.id } })).not.toBeNull();
  });
});

describe("rejectUnlistedSessionUser", () => {
  it("allows a session for the allowed user, keeping their other sessions", async () => {
    const dor = await createUser("dor", "dor@example.com");
    await createSession(dor.id);
    expect(await rejectUnlistedSessionUser({ userId: dor.id })).toBeUndefined();
    expect(await prisma.session.count({ where: { userId: dor.id } })).toBe(1);
  });

  it("refuses a session once the user's email is no longer allowed", async () => {
    const old = await createUser("dor", "old-address@example.com");
    expect(await rejectUnlistedSessionUser({ userId: old.id })).toBe(false);
  });

  it("refuses a session for a user bound to a key that is not the email's", async () => {
    const user = await createUser("someone", "dor@example.com");
    expect(await rejectUnlistedSessionUser({ userId: user.id })).toBe(false);
  });

  it("refuses a session for a user that does not exist", async () => {
    expect(await rejectUnlistedSessionUser({ userId: crypto.randomUUID() })).toBe(false);
  });
});

describe("users table", () => {
  it("allows only one user per config key", async () => {
    await createUser("dor", "a@example.com");
    await expect(createUser("dor", "b@example.com")).rejects.toMatchObject({ code: "P2002" });
  });

  it("deletes a user's sessions together with the user", async () => {
    const user = await createUser("dor");
    await createSession(user.id);
    await prisma.user.delete({ where: { id: user.id } });
    expect(await prisma.session.count()).toBe(0);
  });
});

describe("Better Auth configuration", () => {
  it("has no session without a cookie", async () => {
    expect(await auth.api.getSession({ headers: new Headers() })).toBeNull();
  });

  it("sends sign-in to Google with identity-only scopes and our callback URL", async () => {
    const { url } = await auth.api.signInSocial({
      body: { provider: "google", callbackURL: "/" },
    });
    const authorize = new URL(url!);

    expect(authorize.origin).toBe("https://accounts.google.com");
    expect(authorize.searchParams.get("redirect_uri")).toBe(
      `${process.env.BETTER_AUTH_URL}/api/auth/callback/google`,
    );
    expect(authorize.searchParams.get("scope")?.split(" ").sort()).toEqual([
      "email",
      "openid",
      "profile",
    ]);
    expect(authorize.searchParams.get("prompt")).toBe("select_account");
    expect(authorize.searchParams.get("state")).toBeTruthy();
  });

  it("refreshes the stored email from Google on every sign-in", () => {
    // Otherwise a changed Google email stays stale and getCurrentUser signs the user out.
    expect(auth.options.socialProviders?.google?.overrideUserInfoOnSignIn).toBe(true);
  });

  it("keeps a session for 30 days, extended at most once a day (spec 3)", () => {
    expect(auth.options.session).toEqual({ expiresIn: 30 * 86_400, updateAge: 86_400 });
  });

  it("does not offer email/password sign-up", async () => {
    await expect(
      auth.api.signUpEmail({
        body: { email: "dor@example.com", password: "a-long-password-123", name: "Dor" },
      }),
    ).rejects.toThrow();
    expect(await prisma.user.count()).toBe(0);
  });
});

describe("the work data and the sign-in data", () => {
  it("are separate: replacing the user row keeps the member and its settings", async () => {
    await createMember();
    await createSettings();
    await createUser("dor", "dor-old@example.com");

    // USER_EMAIL_DOR now names another Google account, which signs in.
    await assignConfigKey({ email: "dor@example.com" });

    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.member.count()).toBe(1);
    expect(await prisma.workSettings.findUnique({ where: { memberKey: "dor" } })).not.toBeNull();
  });
});

describe("rate limiting", () => {
  it("counts sign-in attempts in the database, shared by every server instance", () => {
    // Only the storage is set: "enabled" is left to Better Auth's default, on in
    // production (the E2E tests check it there) and off in development and tests.
    expect(auth.options.rateLimit).toEqual({ storage: "database" });
  });
});
