/** Request and response helpers of the site's JSON routes. */

/** Exactly this type: a look-alike such as "text/plain; x=application/json" skips preflight. */
export function isJson(request: Request): boolean {
  const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  return type === "application/json";
}

function noStore(init: HeadersInit): Headers {
  const headers = new Headers(init);
  headers.set("Cache-Control", "no-store");
  return headers;
}

export function reply(status: number, body: object, headers: HeadersInit = {}): Response {
  return Response.json({ ok: status < 400, ...body }, { status, headers: noStore(headers) });
}

/** The body as text, or null as soon as it grows past `max` bytes. */
export async function readLimited(request: Request, max: number): Promise<string | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
