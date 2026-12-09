import { randomUUID } from "node:crypto";

import {
  generateKey,
  hashKey,
  looksLikeKey,
  type NewPartner,
  type Partner,
  type PartnerDetails,
} from "../domain/partner";
import type { Logger, PartnerRepository, PartnerRedemptions, VoucherRepository } from "../ports";

/**
 * A key is looked up on every partner request; a suspension or a new key reaches a server that
 * cached the old answer within this time.
 */
const CACHE_MS = 5_000;
const TOUCH_GAP_MS = 60_000;
const CACHE_MAX = 1_000;

/**
 * The registry of partner companies. Keys are made here, shown once and kept only as a hash.
 * Inputs are expected to have passed `newPartnerSchema` / `partnerDetailsSchema`.
 */
export class PartnerService {
  private readonly cache = new Map<string, { partner: Partner; until: number }>();

  constructor(
    private readonly partners: PartnerRepository,
    private readonly vouchers: VoucherRepository,
    private readonly logger: Logger,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** `key` is shown to the team once; it cannot be read again. Null when the name is taken. */
  async create(input: NewPartner): Promise<{ partner: Partner; key: string } | null> {
    const key = generateKey();
    const at = this.now().toISOString();
    const stored = {
      id: randomUUID(),
      name: input.name,
      contactEmail: input.contactEmail,
      note: input.note,
      status: "active" as const,
      keyHash: hashKey(key),
      keyHint: key.slice(-4),
      createdAt: at,
      keyIssuedAt: at,
    };
    if (!(await this.partners.create(stored))) return null;
    const { keyHash: _, ...partner } = stored;
    return { partner, key };
  }

  list(): Promise<Partner[]> {
    return this.partners.list();
  }

  get(id: string): Promise<Partner | null> {
    return this.partners.find(id);
  }

  /** The old key stops working at once on this server, within seconds on the others. */
  async rotateKey(id: string): Promise<string | null> {
    const key = generateKey();
    const done = await this.partners.setKey(id, hashKey(key), key.slice(-4), this.now());
    this.cache.clear();
    return done ? key : null;
  }

  async suspend(id: string): Promise<boolean> {
    const done = await this.partners.setStatus(id, "suspended", this.now());
    this.cache.clear();
    return done;
  }

  async reactivate(id: string): Promise<boolean> {
    const done = await this.partners.setStatus(id, "active", this.now());
    this.cache.clear();
    return done;
  }

  updateDetails(id: string, details: PartnerDetails): Promise<boolean> {
    return this.partners.updateDetails(id, details);
  }

  /** The partner's name for an active partner's key; null for anything else. */
  async authenticate(key: string): Promise<{ name: string } | null> {
    if (!looksLikeKey(key)) return null;
    const hash = hashKey(key);
    const at = this.now().getTime();
    const cached = this.cache.get(hash);
    if (cached && cached.until > at) return { name: cached.partner.name };
    this.cache.delete(hash);
    const partner = await this.partners.findByKeyHash(hash);
    if (!partner || partner.status !== "active") return null;
    if (this.cache.size >= CACHE_MAX) this.cache.clear();
    this.cache.set(hash, { partner, until: at + CACHE_MS });
    // Whether it was used lately is not worth failing a request over.
    this.partners.touch(partner.id, this.now(), TOUCH_GAP_MS).catch((error: unknown) => {
      this.logger.warn("Partner use not recorded", {
        error: error instanceof Error ? error.message : String(error),
      });
    });
    return { name: partner.name };
  }

  /** The most recent approved redemptions made under the partner's name, and the totals. */
  redemptionsOf(partnerName: string, limit = 50): Promise<PartnerRedemptions> {
    return this.vouchers.approvedRedemptionsOf(partnerName, limit);
  }
}
