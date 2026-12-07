/**
 * Runs `task` shortly after start-up and then at a fixed pause after each run, so two runs
 * never overlap. A failed run is reported and the next one still happens.
 */
export function repeat(
  task: () => Promise<unknown>,
  { firstDelayMs, everyMs }: { firstDelayMs: number; everyMs: number },
): () => void {
  let timer: ReturnType<typeof setTimeout>;
  let stopped = false;
  const later = (delay: number) => {
    timer = setTimeout(async () => {
      try {
        await task();
      } catch (error) {
        console.error("Scheduled task failed:", error instanceof Error ? error.message : error);
      }
      if (!stopped) later(everyMs);
    }, delay);
    // Never keeps a stopping server alive.
    timer.unref?.();
  };
  later(firstDelayMs);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
