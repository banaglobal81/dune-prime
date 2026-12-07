import { describe, expect, it } from "vitest";

import { addressKey, clientIp } from "../src/security/client-ip";

describe("visitor address", () => {
  it("reads the proxy header, groups IPv6 and ignores junk", () => {
    const headers = new Headers({ "x-real-ip": "203.0.113.5", "x-forwarded-for": "1.2.3.4" });
    expect(clientIp(headers)).toBe("203.0.113.5");
    expect(clientIp(new Headers({ "x-forwarded-for": "1.1.1.1, 2.2.2.2" }))).toBe("2.2.2.2");
    expect(addressKey("2001:db8:1:2:aaaa::1")).toBe(addressKey("2001:0db8:0001:0002::9"));
    expect(addressKey("::ffff:203.0.113.5")).toBe("203.0.113.5");
    expect(addressKey("x".repeat(500))).toBeUndefined();
  });

  it("believes Cloudflare's visitor header only from a Cloudflare address", () => {
    const claim = (peer: string) =>
      clientIp(new Headers({ "x-real-ip": peer, "cf-connecting-ip": "192.0.2.44" }));
    expect(claim("104.16.0.9")).toBe("192.0.2.44");
    expect(claim("2606:4700::1")).toBe("192.0.2.44");
    expect(claim("203.0.113.5")).toBe("203.0.113.5");
  });
});
