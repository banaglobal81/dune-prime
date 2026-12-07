import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signed values kept in a cookie instead of the database: `base64url(json).mac`. The label binds
 * a value to one purpose. Signed, not encrypted: never put a secret in one.
 */
const mac = (key: string, label: string, body: string) =>
  createHmac("sha256", key).update(`seal:${label}:${body}`).digest("base64url");

export function seal(key: string, label: string, value: object, expiresAt: number): string {
  const body = Buffer.from(JSON.stringify({ value, expiresAt })).toString("base64url");
  return `${body}.${mac(key, label, body)}`;
}

/** The value, or null if it was altered, made for another purpose or has expired. */
export function unseal<T>(
  key: string,
  label: string,
  sealed: string | undefined,
  now: number,
): T | null {
  const [body, signature, extra] = sealed?.split(".") ?? [];
  if (!body || !signature || extra !== undefined) return null;
  const expected = Buffer.from(mac(key, label, body));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  const data = JSON.parse(Buffer.from(body, "base64url").toString()) as {
    value: T;
    expiresAt: number;
  };
  return data.expiresAt > now ? data.value : null;
}
