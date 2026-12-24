import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MIN_GAP_MS, RETRY_DELAYS_MS, createRefresher, retryDelay } from "./refresher";

describe("retryDelay", () => {
  it("waits 2, 5, 10 and 30 seconds, then every minute (spec 12)", () => {
    expect([1, 2, 3, 4, 5].map(retryDelay)).toEqual([2_000, 5_000, 10_000, 30_000, 60_000]);
    expect(retryDelay(6)).toBe(60_000);
    expect(retryDelay(100)).toBe(RETRY_DELAYS_MS.at(-1));
  });
});

describe("createRefresher", () => {
  let visible: boolean;
  let serverUp: boolean;
  let reload: ReturnType<typeof vi.fn<() => void>>;
  let report: ReturnType<typeof vi.fn<(ok: boolean) => void>>;
  let check: ReturnType<typeof vi.fn<() => Promise<boolean>>>;
  let refresher: ReturnType<typeof createRefresher>;

  beforeEach(() => {
    vi.useFakeTimers();
    visible = true;
    serverUp = true;
    reload = vi.fn();
    report = vi.fn();
    check = vi.fn(async () => serverUp);
    refresher = createRefresher({ check, reload, report, isVisible: () => visible });
  });
  afterEach(() => {
    refresher.stop();
    vi.useRealTimers();
  });

  /** Lets the pending check answer. */
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it("checks the server, then reloads", async () => {
    refresher.refresh();
    await settle();
    expect(check).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("merges requests that come together into one reload", async () => {
    refresher.refresh();
    refresher.refresh();
    refresher.refresh();
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("reloads once more after the gap for a request soon after a reload", async () => {
    refresher.refresh();
    await settle();
    refresher.refresh();
    refresher.refresh();
    await vi.advanceTimersByTimeAsync(MIN_GAP_MS - 1);
    expect(reload).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("doesn't reload while the server can't be reached, and tries again after growing delays", async () => {
    serverUp = false;
    refresher.refresh();
    await settle();
    expect(report).toHaveBeenLastCalledWith(false);
    expect(reload).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_999);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(check).toHaveBeenCalledTimes(3);

    serverUp = true;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(check).toHaveBeenCalledTimes(4);
    expect(report).toHaveBeenLastCalledWith(true);
    expect(reload).toHaveBeenCalledTimes(1);
    // Up again: no more retries.
    await vi.advanceTimersByTimeAsync(120_000);
    expect(check).toHaveBeenCalledTimes(4);
  });

  it("counts a failed check once, even when its report leads to failed()", async () => {
    // As in the app: the report reaches the connection listener, which calls failed().
    report.mockImplementation((ok) => {
      if (!ok) refresher.failed();
    });
    serverUp = false;
    refresher.refresh();
    await settle();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(check).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledTimes(3);
  });

  it("starts trying again when a request elsewhere failed", async () => {
    serverUp = false;
    refresher.failed();
    refresher.failed();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(check).toHaveBeenCalledTimes(1);
    // The next delay, not the first again.
    await vi.advanceTimersByTimeAsync(4_999);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("doesn't retry while hidden, and a return replaces a waiting retry", async () => {
    serverUp = false;
    refresher.refresh();
    await settle();
    refresher.hidden();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(check).toHaveBeenCalledTimes(1);

    visible = false;
    refresher.failed();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(check).toHaveBeenCalledTimes(1);

    visible = true;
    serverUp = true;
    refresher.refresh();
    await settle();
    expect(check).toHaveBeenCalledTimes(2);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
