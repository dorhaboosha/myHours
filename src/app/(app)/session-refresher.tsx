"use client";

import { useEffect } from "react";
import { authClient } from "@/lib/auth-client";

/**
 * Keeps the 30-day session rolling (spec 3). Asks Better Auth's own route for the
 * session when the app opens and whenever it comes back to the screen: once a day that
 * request extends the session in the database and sends the browser a cookie with the
 * new expiry, which a Server Component can't do. Renders nothing; a failure only means
 * the next visit tries again.
 */
export function SessionRefresher() {
  useEffect(() => {
    const refresh = () => {
      authClient.getSession().catch(() => {});
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => document.removeEventListener("visibilitychange", refreshWhenVisible);
  }, []);
  return null;
}
