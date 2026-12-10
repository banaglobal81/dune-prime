import "server-only";

import { runtime } from "./runtime";

type Bookings = Awaited<ReturnType<typeof runtime>>["bookings"];

/** A route handler for one booking operation; 503 while the server cannot start. */
export function bookingRoute(name: Exclude<keyof Bookings, "receive">) {
  return async (request: Request): Promise<Response> => {
    const app = await runtime().catch(() => null);
    if (!app) return Response.json({ ok: false, error: "unavailable" }, { status: 503 });
    return app.bookings[name](request);
  };
}
