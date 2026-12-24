"use client";

import { useEffect, useState } from "react";

/**
 * The current moment, moving on at the start of every minute, and at once when the app
 * comes back to the screen (a phone wakes the page up long after its last tick). Starts
 * from the server's moment, so the first render matches the server's HTML.
 */
export function useNow(serverNow: Date): Date {
  const [now, setNow] = useState(serverNow);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const current = new Date();
      setNow(current);
      // A little past the next whole minute, so the minute shown has really changed.
      timer = setTimeout(tick, 60_000 - (current.getTime() % 60_000) + 50);
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      tick();
    };
    tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return now;
}
