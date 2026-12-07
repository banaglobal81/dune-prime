import "server-only";

import { runtime } from "./runtime";

/** A route handler for one account operation; 503 while the server cannot start. */
type Accounts = Awaited<ReturnType<typeof runtime>>["accounts"];

export function accountRoute(name: keyof Accounts) {
  return async (request: Request): Promise<Response> => {
    const app = await runtime().catch(() => null);
    if (!app) return Response.json({ ok: false, error: "unavailable" }, { status: 503 });
    return app.accounts[name](request);
  };
}
