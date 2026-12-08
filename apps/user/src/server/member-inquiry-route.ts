import "server-only";

import { runtime } from "./runtime";

type MemberInquiries = Awaited<ReturnType<typeof runtime>>["memberInquiries"];

/** A route handler for one operation on members' inquiries; 503 while the server cannot start. */
export function memberInquiryRoute(name: keyof MemberInquiries) {
  return async (request: Request): Promise<Response> => {
    const app = await runtime().catch(() => null);
    if (!app) return Response.json({ ok: false, error: "unavailable" }, { status: 503 });
    return app.memberInquiries[name](request);
  };
}
