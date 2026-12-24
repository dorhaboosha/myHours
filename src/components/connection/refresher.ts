// When to load the page's data again (spec 12), without React so it can be tested
// on its own. Every reload first checks that the server answers: Next.js turns a page
// reload that can't reach the server into a full browser navigation, which would show the
// browser's error page and lose whatever was typed.

/** Delays before each retry while the server can't be reached: the last one repeats. */
export const RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 30_000, 60_000] as const;

/** Requests closer together than this after a reload wait, then reload once more. */
export const MIN_GAP_MS = 1_000;

/** The delay before trying again after this many failures in a row (1 or more). */
export function retryDelay(failures: number): number {
  return RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length) - 1];
}

type Options = {
  /** Whether the server answers. */
  check: () => Promise<boolean>;
  /** Loads the page's data again. */
  reload: () => void;
  /** After each check: whether it reached the server. */
  report: (ok: boolean) => void;
  isVisible: () => boolean;
};

export type Refresher = ReturnType<typeof createRefresher>;

/**
 * refresh() loads again, soon. Requests together become one: those that come while the
 * server is being checked share its reload, and one soon after a reload waits for the gap
 * to end, then reloads once more, so nothing that happened meanwhile is missed. While the
 * server can't be reached, it tries again after growing delays, only while the page is
 * visible (the return to it loads anyway).
 */
export function createRefresher({ check, reload, report, isVisible }: Options) {
  let checking = false;
  let lastReload = Number.NEGATIVE_INFINITY;
  let failures = 0;
  let gapTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  function cancelRetry() {
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
  }

  function scheduleRetry() {
    cancelRetry();
    if (!stopped && isVisible()) retryTimer = setTimeout(refresh, retryDelay(failures));
  }

  async function run() {
    checking = true;
    let ok = false;
    try {
      ok = await check();
    } catch {
      ok = false;
    }
    if (stopped) {
      checking = false;
      return;
    }
    // Recorded before it's reported: a listener that hears of the failure (and calls
    // failed()) finds the retry already on its way, so the delays grow once per check.
    if (ok) {
      failures = 0;
      lastReload = Date.now();
    } else {
      failures++;
      scheduleRetry();
    }
    checking = false;
    report(ok);
    if (ok) reload();
  }

  function refresh() {
    cancelRetry();
    // A reload is coming, and will load the newest.
    if (stopped || checking || gapTimer !== null) return;
    const wait = lastReload + MIN_GAP_MS - Date.now();
    if (wait > 0) {
      gapTimer = setTimeout(() => {
        gapTimer = null;
        void run();
      }, wait);
      return;
    }
    void run();
  }

  return {
    refresh,
    /** A request elsewhere failed: check again after a delay, unless already on it. */
    failed() {
      if (stopped || checking || gapTimer !== null || retryTimer !== null) return;
      failures++;
      scheduleRetry();
    },
    /** Hidden: no retries in the background. */
    hidden: cancelRetry,
    stop() {
      stopped = true;
      cancelRetry();
      if (gapTimer !== null) clearTimeout(gapTimer);
      gapTimer = null;
    },
  };
}
