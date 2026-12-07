import "server-only";

import { runtime } from "./runtime";

type Vouchers = Awaited<ReturnType<typeof runtime>>["vouchers"];

/** A route handler for one voucher operation; 503 while the server cannot start. */
export function voucherRoute(name: keyof Vouchers) {
  return async (request: Request): Promise<Response> => {
    const app = await runtime().catch(() => null);
    if (!app) return Response.json({ ok: false, error: "unavailable" }, { status: 503 });
    return app.vouchers[name](request);
  };
}
