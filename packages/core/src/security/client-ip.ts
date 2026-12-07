import { isIP } from "node:net";

import { isCloudflare } from "./cloudflare";

/**
 * The visitor's address, used to limit repeated requests. Railway's proxy sets `X-Real-IP`;
 * without it, the last `X-Forwarded-For` entry (the one added closest to us) is used.
 * dunepr.com is behind Cloudflare, which names the visitor in `CF-Connecting-IP`; that header
 * is believed only when the request really arrives from Cloudflare, so it cannot be forged
 * by calling the Railway address directly. Values that are not addresses are ignored.
 */
export function clientIp(headers: Headers): string | undefined {
  const peer = (
    headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",").at(-1)
  )?.trim();
  const visitor =
    peer && isCloudflare(peer) ? addressKey(headers.get("cf-connecting-ip") ?? undefined) : null;
  return visitor ?? addressKey(peer);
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
