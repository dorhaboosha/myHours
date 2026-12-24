"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import {
  connectionState,
  reportRequest,
  subscribeToConnection,
} from "@/components/connection/connection-state";
import { createRefresher } from "@/components/connection/refresher";

/** Whether the server answers. Offline, it isn't asked: that would only fail. */
async function serverAnswers(): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    const response = await fetch("/api/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Keeps every signed-in screen current (spec 12): when coming back to the app (visible
 * again, back online) it loads the page's data from the server again, so a day started
 * on another device shows. Open forms keep what was typed. While the server can't be
 * reached it tries again, and the notice under the header says so. Renders nothing.
 */
export function DataRefresher() {
  const router = useRouter();
  const [, startTransition] = useTransition();

  useEffect(() => {
    const refresher = createRefresher({
      check: serverAnswers,
      reload: () => startTransition(() => router.refresh()),
      report: reportRequest,
      isVisible: () => document.visibilityState === "visible",
    });

    const onVisibility = () =>
      document.visibilityState === "visible" ? refresher.refresh() : refresher.hidden();
    // Offline: what is shown may be out of date until a load works again.
    const onOffline = () => reportRequest(false);
    // A request failed (here, or anywhere in the app): try again until one works.
    const onConnection = () => {
      if (connectionState() !== "connected") refresher.failed();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", refresher.refresh);
    window.addEventListener("offline", onOffline);
    const unsubscribe = subscribeToConnection(onConnection);
    if (connectionState() !== "connected") refresher.failed();

    return () => {
      refresher.stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", refresher.refresh);
      window.removeEventListener("offline", onOffline);
      unsubscribe();
    };
  }, [router]);

  return null;
}
