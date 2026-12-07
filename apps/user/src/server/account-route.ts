import "server-only";

import type { createAuthHandlers } from "./auth";
import { runtime } from "./runtime";

/** A route handler for one account operation; 503 while the server cannot start. */
export function accountRoute(name: keyof ReturnType<typeof createAuthHandlers>) {
  return async (request: Request): Promise<Response> => {
    const app = await runtime().catch(() => null);
    if (!app) return Response.json({ ok: false, error: "unavailable" }, { status: 503 });
    return app.accounts[name](request);
  };
}
