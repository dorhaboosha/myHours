import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/prisma";
import {
  assignConfigKey,
  rejectUnlistedOrUnverified,
  rejectUnlistedSessionUser,
} from "@/modules/auth/hooks";

const DAY_IN_SECONDS = 60 * 60 * 24;

// Sign-in with Google only, asking for basic identity (openid, email, profile), as in
// OurFinance (spec 3). No email/password sign-in: Better Auth leaves it off unless enabled.
// BETTER_AUTH_SECRET and BETTER_AUTH_URL are read from the environment by Better Auth.
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      // Always show the account chooser, so signing in with the wrong account is easy to fix.
      prompt: "select_account",
      // Copy Google's current name and email to the user on every sign-in, after
      // validateUserInfo has checked them and before the session is created. Otherwise
      // a changed Google email would stay stale here and fail the per-request check.
      overrideUserInfoOnSignIn: true,
    },
  },
  // A long session (spec 3), so a week or two away from work doesn't mean signing in
  // again: 30 days, extended at most once a day while the app is used.
  session: {
    expiresIn: 30 * DAY_IN_SECONDS,
    updateAge: DAY_IN_SECONDS,
  },
  user: {
    validateUserInfo: rejectUnlistedOrUnverified,
    additionalFields: {
      // Set by the server only (input: false); clients can never choose it.
      configKey: { type: "string", required: false, input: false },
    },
  },
  account: {
    encryptOAuthTokens: true,
  },
  databaseHooks: {
    user: { create: { before: assignConfigKey } },
    // On every sign-in, also for an existing user: see the hook.
    session: { create: { before: rejectUnlistedSessionUser } },
  },
  // On in production (Better Auth's default), counted in the database (spec 16): each
  // serverless instance has its own memory, so a count in memory would barely limit.
  rateLimit: { storage: "database" },
  onAPIError: {
    // Failed sign-ins land back on the login page with ?error=<code>.
    errorURL: "/login",
  },
  // Must stay last: lets Server Actions set the session cookie.
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
