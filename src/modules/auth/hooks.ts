// Better Auth hooks that keep the app limited to the allowed user (spec 3), as in
// OurFinance. Kept separate from the Better Auth config so they can be tested directly.

import { prisma } from "@/lib/prisma";
import { findAllowedUserKey } from "./allowlist";

/** Error codes Better Auth puts in the redirect (/login?error=<code>). */
export const NOT_ALLOWED = "not_allowed";
export const EMAIL_NOT_VERIFIED = "email_not_verified";

/**
 * user.validateUserInfo: runs before a user is created, before an account is linked,
 * and on every Google sign-in, with what Google returned just now. Both conditions
 * must hold (spec 3): Google says the email is verified (email_verified = true), and
 * it is the allowed email. Otherwise no user and no session are created.
 */
export function rejectUnlistedOrUnverified({
  user,
}: {
  user: { email?: unknown; emailVerified?: unknown };
}) {
  const email = typeof user.email === "string" ? user.email : undefined;
  if (!findAllowedUserKey(email)) return { error: NOT_ALLOWED };
  if (user.emailVerified !== true) return { error: EMAIL_NOT_VERIFIED };
}

/**
 * databaseHooks.user.create.before: link the new user to their entry in app.config.ts.
 * If USER_EMAIL_DOR was changed to another Google account, the old user row still holds
 * the key; it can never sign in again (its email is no longer allowed), so it is
 * removed, with its sessions and accounts, and the key passes to the new account.
 * Nothing else is lost: the work hours belong to the member, not to the user row
 * (spec 3).
 */
export async function assignConfigKey<T extends { email: string }>(user: T) {
  const configKey = findAllowedUserKey(user.email);
  if (!configKey) return false;
  await prisma.user.deleteMany({
    where: { configKey, email: { not: user.email.toLowerCase() } },
  });
  return { data: { ...user, configKey } };
}

/**
 * databaseHooks.session.create.before, on every sign-in (after Google's current email
 * has been copied to the user): refuses a session for a user whose email is no longer
 * allowed, or no longer belongs to the user's key.
 *
 * With one user a row's key can only be "dor", so OurFinance's rebinding of an account
 * to the other member is left out: add it back with a second user.
 */
export async function rejectUnlistedSessionUser(session: { userId: string }) {
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { email: true, configKey: true },
  });
  const allowedKey = findAllowedUserKey(user?.email);
  if (!user || !allowedKey || user.configKey !== allowedKey) return false;
}
