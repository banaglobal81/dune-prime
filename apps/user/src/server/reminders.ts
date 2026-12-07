import { runtime } from "./runtime";
import { repeat } from "./schedule";

/**
 * Re-alerts owners about inquiries still "New" (handoff v4.4, page 6), once an hour.
 * Assumes one server instance: several could remind about the same inquiry twice.
 */
export function startReminders(): void {
  repeat(async () => (await runtime()).remind(), { firstDelayMs: 60_000, everyMs: 3_600_000 });
}
