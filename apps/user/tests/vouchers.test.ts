import { describe, expect, it } from "vitest";

import { MemoryUserRepository } from "@dune-prime/core/adapters/memory-users";
import { MemoryVoucherRepository } from "@dune-prime/core/adapters/memory-vouchers";
import { AuthService } from "@dune-prime/core/services/AuthService";
import { VoucherService } from "@dune-prime/core/services/VoucherService";

import { cardFinish } from "../src/lib/vouchers";
import { createVoucherHandlers } from "../src/server/vouchers";

const logger = { info: () => {}, warn: () => {}, error: () => {} };
const texts = { en: { name: "Card", description: "", terms: "Terms" } };

describe("stay cards without a payment provider", () => {
  it("lists published products, says purchase is closed and refuses checkout", async () => {
    const vouchers = new VoucherService(new MemoryVoucherRepository(async () => null), logger);
    await vouchers.saveProduct({ value: 75_000, validMonths: 12, published: true, texts });
    await vouchers.saveProduct({ value: 50_000, validMonths: 12, published: false, texts });
    const app = createVoucherHandlers({
      auth: new AuthService(new MemoryUserRepository(), logger),
      vouchers,
      mailer: { name: "test", send: async () => {} },
      siteUrl: "https://site.test",
      logger,
      secureCookies: false,
    });

    const response = await app.products(new Request("http://site.test/api/vouchers/products/"));
    expect(await response.json()).toMatchObject({
      purchaseOpen: false,
      products: [{ value: 75_000, name: "Card" }],
    });
    const [product] = await vouchers.products();
    const request = { productId: product!.id, version: product!.updatedAt, locale: "en" as const };
    const urls = () => ({ successUrl: "", cancelUrl: "" });
    expect(await vouchers.checkout({} as never, request, urls)).toBe("closed");
  });
});

describe("card finish", () => {
  it("follows the value range", () => {
    expect([10_000, 99_900].map(cardFinish)).toEqual(["sand", "sand"]);
    expect([100_000, 499_900].map(cardFinish)).toEqual(["clay", "clay"]);
    expect([500_000, 999_900].map(cardFinish)).toEqual(["lagoon", "lagoon"]);
    expect([1_000_000, 10_000_000].map(cardFinish)).toEqual(["night", "night"]);
  });
});
