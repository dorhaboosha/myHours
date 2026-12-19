import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getUserConfig } from "@/config/app.config";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { findAllowedUserKey } from "./allowlist";

/**
 * The signed-in member, as pages, actions and components need it (spec 3): the key
 * every business table uses. No email, tokens or other Google data.
 */
export type CurrentUser = {
  key: string;
};

/**
 * The signed-in member, or null. Validates the session cookie against the database, and
 * checks the allowlist on every request: once USER_EMAIL_DOR names another account, the
 * old one is signed out at once, not only at its next sign-in.
 * Wrapped in React's cache(): the layout and the page share one lookup per request.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Read only: a Server Component can't write the cookie, so refreshing here would extend
  // the session in the database while the browser's cookie kept its old expiry, and the
  // next refresh, finding the session fresh, would never extend the cookie. The session
  // is refreshed by SessionRefresher instead, through Better Auth's route.
  const session = await auth.api.getSession({
    headers: await headers(),
    query: { disableRefresh: true },
  });
  if (!session) return null;

  const { email, configKey } = session.user;
  const allowedKey = findAllowedUserKey(email);
  // The email must still be allowed, and still belong to the same user.
  if (!allowedKey || allowedKey !== configKey) return null;
  if (!getUserConfig(allowedKey)) return null;

  const member = await prisma.member.findUnique({
    where: { key: allowedKey },
    select: { key: true },
  });
  // The seed creates the member; without it, nothing in the app can work.
  if (!member) throw new Error(`No member "${allowedKey}" in the database: run npm run db:seed`);

  return { key: member.key };
});

/** The server-side authorization check: use it in every protected page, action and route. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
