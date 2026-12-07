import { afterEach, describe, expect, it, vi } from "vitest";

import { repeat } from "../src/server/schedule";

describe("repeat", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("runs after the first delay, then hourly, and survives a failure", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const task = vi.fn().mockRejectedValueOnce(new Error("database down"));
    const stop = repeat(task, { firstDelayMs: 1_000, everyMs: 10_000 });

    await vi.advanceTimersByTimeAsync(999);
    expect(task).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(task).toHaveBeenCalledTimes(2);

    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(task).toHaveBeenCalledTimes(2);
  });
});
