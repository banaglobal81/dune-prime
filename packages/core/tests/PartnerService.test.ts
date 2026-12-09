import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import { MemoryPartnerRepository } from "../src/adapters/memory-partners";
import { MemoryVoucherRepository } from "../src/adapters/memory-vouchers";
import { hashKey, newPartnerSchema } from "../src/domain/partner";
import { PartnerService } from "../src/services/PartnerService";
import { silentLogger } from "../src/testing/fakes";

const input = { name: "Acme Stays", contactEmail: "ops@acme.example", note: "Contract 42" };

let clock: Date;
let repo: MemoryPartnerRepository;
let vouchers: MemoryVoucherRepository;
let service: PartnerService;

beforeEach(() => {
  clock = new Date("2026-12-09T10:00:00Z");
  repo = new MemoryPartnerRepository();
  vouchers = new MemoryVoucherRepository(async () => null);
  service = new PartnerService(repo, vouchers, silentLogger, () => clock);
});

describe("PartnerService", () => {
  it("issues a long random key once and keeps only its hash", async () => {
    const created = (await service.create(input))!;
    expect(created.key).toMatch(/^dpk_[A-Za-z0-9_-]{43}$/);
    expect(created.partner).toMatchObject({
      name: input.name,
      status: "active",
      keyHint: created.key.slice(-4),
    });
    expect(JSON.stringify(created.partner)).not.toContain(created.key);
    expect(JSON.stringify(await service.list())).not.toContain(hashKey(created.key));
    expect(await service.authenticate(created.key)).toEqual({ name: input.name });
    const other = (await service.create({ ...input, name: "Other" }))!;
    expect(other.key).not.toBe(created.key);
  });

  it("refuses a name in use, in any case", async () => {
    await service.create(input);
    expect(await service.create({ ...input, name: "acme STAYS" })).toBeNull();
  });

  it("checks names, emails and notes", () => {
    for (const name of ["", " ", "-x", "a".repeat(41), "<b>", "a:b"]) {
      expect(newPartnerSchema.safeParse({ ...input, name }).success).toBe(false);
    }
    expect(newPartnerSchema.safeParse({ ...input, contactEmail: "no" }).success).toBe(false);
    expect(newPartnerSchema.safeParse({ ...input, note: "x".repeat(501) }).success).toBe(false);
    expect(newPartnerSchema.safeParse({ ...input, note: undefined }).data?.note).toBe("");
  });

  it("answers nothing for unknown, short or odd keys", async () => {
    await service.create(input);
    for (const key of ["", "short", "dpk_" + "a".repeat(43), "x".repeat(300), "a b".repeat(20)]) {
      expect(await service.authenticate(key)).toBeNull();
    }
  });

  it("stops the old key when a new one is made", async () => {
    const { partner, key } = (await service.create(input))!;
    expect(await service.authenticate(key)).not.toBeNull();
    const next = (await service.rotateKey(partner.id))!;
    expect(next).not.toBe(key);
    expect(await service.authenticate(key)).toBeNull();
    expect(await service.authenticate(next)).toEqual({ name: input.name });
    expect((await service.get(partner.id))!.keyHint).toBe(next.slice(-4));
    expect(await service.rotateKey(randomUUID())).toBeNull();
  });

  it("refuses a suspended partner at once and accepts it again when reactivated", async () => {
    const { partner, key } = (await service.create(input))!;
    await service.authenticate(key);
    expect(await service.suspend(partner.id)).toBe(true);
    expect(await service.authenticate(key)).toBeNull();
    expect((await service.get(partner.id))!).toMatchObject({
      status: "suspended",
      suspendedAt: clock.toISOString(),
    });
    expect(await service.reactivate(partner.id)).toBe(true);
    expect(await service.authenticate(key)).toEqual({ name: input.name });
    expect(await service.suspend(randomUUID())).toBe(false);
  });

  it("picks up a change made through another server within seconds", async () => {
    const { partner, key } = (await service.create(input))!;
    await service.authenticate(key);
    // Another process suspends it: this one only has its short cache.
    await repo.setStatus(partner.id, "suspended", clock);
    expect(await service.authenticate(key)).not.toBeNull();
    clock = new Date(clock.getTime() + 6_000);
    expect(await service.authenticate(key)).toBeNull();
  });

  it("records use at most once a minute", async () => {
    const { partner, key } = (await service.create(input))!;
    const used = async () => (await service.get(partner.id))!.lastUsedAt;
    expect(await used()).toBeUndefined();
    await service.authenticate(key);
    await new Promise((r) => setTimeout(r));
    const first = clock.toISOString();
    expect(await used()).toBe(first);
    clock = new Date(clock.getTime() + 10_000);
    await service.authenticate(key);
    await new Promise((r) => setTimeout(r));
    expect(await used()).toBe(first);
    clock = new Date(clock.getTime() + 55_000);
    await service.authenticate(key);
    await new Promise((r) => setTimeout(r));
    expect(await used()).toBe(clock.toISOString());
  });

  it("updates the details but not the name", async () => {
    const { partner } = (await service.create(input))!;
    expect(
      await service.updateDetails(partner.id, {
        contactEmail: "new@acme.example",
        note: "Renewed",
      }),
    ).toBe(true);
    expect(await service.get(partner.id)).toMatchObject({
      name: input.name,
      contactEmail: "new@acme.example",
      note: "Renewed",
    });
    expect(await service.updateDetails(randomUUID(), { contactEmail: "a@b.c", note: "" })).toBe(
      false,
    );
  });

  it("lists approved redemptions of a partner with totals", async () => {
    expect(await service.redemptionsOf("Acme Stays", 10)).toEqual({
      redemptions: [],
      count: 0,
      total: 0,
    });
  });
});
