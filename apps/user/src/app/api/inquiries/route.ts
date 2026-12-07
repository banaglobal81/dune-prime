import { runtime } from "@/server/runtime";

export async function POST(request: Request): Promise<Response> {
  const app = await runtime().catch(() => null);
  if (!app) return Response.json({ ok: false, error: "unavailable" }, { status: 503 });
  return app.handleInquiry(request);
}
