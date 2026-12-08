import "server-only";

import { partnerError } from "./partner";
import { runtime } from "./runtime";

type Partner = Awaited<ReturnType<typeof runtime>>["partner"];

/** Runs one partner operation; 503 while the server cannot start. */
export async function partnerRoute(work: (partner: Partner) => Promise<Response>) {
  const app = await runtime().catch(() => null);
  return app ? work(app.partner) : partnerError("unavailable");
}
