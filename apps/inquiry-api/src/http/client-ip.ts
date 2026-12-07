import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

import type { Context } from "hono";

/**
 * The visitor's address, used to limit repeated requests. Railway's proxy sets `X-Real-IP`;
 * without it, the last `X-Forwarded-For` entry (the one added closest to us) is used.
 * Values that are not addresses are ignored.
 */
export function clientIp(c: Context): string | undefined {
  const forwarded = c.req.header("x-forwarded-for")?.split(",").at(-1);
  return addressKey(c.req.header("x-real-ip")) ?? addressKey(forwarded);
}

/**
 * Like `clientIp`, but believes the address the admin panel reports for its own visitor
 * when the request proves it comes from the panel.
 */
export function panelClientIp(c: Context, panelSecret?: string): string | undefined {
  const given = Buffer.from(c.req.header("x-panel-secret") ?? "");
  const expected = Buffer.from(panelSecret ?? "");
  const fromPanel =
    expected.length > 0 && given.length === expected.length && timingSafeEqual(given, expected);
  return (fromPanel ? addressKey(c.req.header("x-panel-client-ip")) : undefined) ?? clientIp(c);
}

/** One key per IPv4 address or IPv6 /64, since a single connection owns a whole /64. */
export function addressKey(value: string | undefined): string | undefined {
  const address = value?.trim().toLowerCase() ?? "";
  const version = isIP(address);
  if (version === 4) return address;
  if (version !== 6) return undefined;
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  if (mapped) return mapped;
  const [head = "", tail = ""] = address.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const zeros = address.includes("::") ? Math.max(0, 8 - left.length - right.length) : 0;
  const groups = [...left, ...Array<string>(zeros).fill("0"), ...right];
  return `${groups
    .slice(0, 4)
    .map((g) => parseInt(g, 16).toString(16))
    .join(":")}::/64`;
}
