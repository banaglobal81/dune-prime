import { createHash, randomBytes } from "node:crypto";

import { z } from "zod";

/** The name goes into the buyer's email and into redemptions, so it cannot change later. */
export const PARTNER_NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$/;
export const PARTNER_NOTE_MAX = 500;

export type PartnerStatus = "active" | "suspended";

/** A company allowed to call the partner API. Never holds the key, only its hint. */
export interface Partner {
  id: string;
  name: string;
  contactEmail: string;
  /** Internal: how the company was vetted, contract reference. */
  note: string;
  status: PartnerStatus;
  /** The last 4 characters of the current key, for telling keys apart. */
  keyHint: string;
  createdAt: string;
  keyIssuedAt: string;
  lastUsedAt?: string;
  suspendedAt?: string;
}

export const partnerDetailsSchema = z.object({
  contactEmail: z.email().max(254),
  note: z.string().trim().max(PARTNER_NOTE_MAX).default(""),
});
export type PartnerDetails = z.infer<typeof partnerDetailsSchema>;

export const newPartnerSchema = partnerDetailsSchema.extend({
  name: z.string().trim().regex(PARTNER_NAME),
});
export type NewPartner = z.infer<typeof newPartnerSchema>;

/** The key a partner sends. Only this hash is stored. */
export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** 32 random bytes: 47 characters in all. */
export const generateKey = () => `dpk_${randomBytes(32).toString("base64url")}`;

/** Whether a header value could be a key at all, before it reaches the database. */
export const looksLikeKey = (key: string) => /^[\x21-\x7e]{32,200}$/.test(key);
