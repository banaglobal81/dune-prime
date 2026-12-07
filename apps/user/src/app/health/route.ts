import { runtime } from "@/server/runtime";

export const dynamic = "force-dynamic";

/** Railway health check: fails while the database cannot be prepared. */
export async function GET(): Promise<Response> {
  const app = await runtime().catch(() => null);
  return app
    ? Response.json({ ok: true, integrations: app.integrations })
    : Response.json({ ok: false }, { status: 503 });
}
