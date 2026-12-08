import "server-only";

import { runtime } from "./runtime";

const DAY = 24 * 60 * 60 * 1000;

/** The privacy policy's inquiry retention: applied when the server starts, then daily. */
export function scheduleRetention() {
  const run = () =>
    runtime()
      .then((r) => r.deleteExpiredInquiries())
      .catch((error: unknown) => {
        console.error("Inquiry retention failed:", error instanceof Error ? error.message : error);
      });
  void run();
  setInterval(run, DAY).unref();
}
