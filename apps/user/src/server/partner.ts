import { z } from "zod";

import { redemptionEmail } from "@dune-prime/core/domain/emails";
import { CURRENCY } from "@dune-prime/core/domain/voucher";
import type { Logger, Mailer, RedemptionRecord } from "@dune-prime/core/ports";
import { RateLimiter } from "@dune-prime/core/security/rateLimit";
import type { PartnerService } from "@dune-prime/core/services/PartnerService";
import type { VoucherService } from "@dune-prime/core/services/VoucherService";

import { isJson, readLimited } from "./http";

const MAX_BODY_BYTES = 4 * 1024;
/** Requests one partner can make in a minute. */
const REQUESTS_PER_MINUTE = 60;

const startSchema = z.object({ serial: z.string().max(64) });
const confirmSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
  // No control characters: the database cannot store a NUL.
  reference: z
    .string()
    .min(1)
    .max(100)
    .regex(/^\P{Cc}*$/u),
});

const STATUS = {
  invalid_request: 400,
  unauthorized: 401,
  not_found: 404,
  card_unavailable: 409,
  expired: 410,
  wrong_code: 422,
  too_many: 429,
  email_failed: 502,
  unavailable: 503,
} as const;

/** Exactly the bodies of docs/partner-api.md: no `ok` field like the site's own routes. */
const answer = (status: number, body: object, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...headers, "Cache-Control": "no-store" } });

export const partnerError = (error: keyof typeof STATUS, headers: Record<string, string> = {}) =>
  answer(STATUS[error], { error }, headers);

const approved = (r: RedemptionRecord) => ({
  redemptionId: r.id,
  status: "approved",
  serial: r.serial,
  amount: r.amount,
  currency: CURRENCY,
  reference: r.reference,
  approvedAt: r.approvedAt,
});

const unapproved = (
  r: { id: string; amount: number; expiresAt: string },
  status: "pending" | "expired",
) => ({
  redemptionId: r.id,
  status,
  amount: r.amount,
  currency: CURRENCY,
  expiresAt: r.expiresAt,
});

interface Deps {
  partners: PartnerService;
  vouchers: VoucherService;
  mailer: Mailer;
  replyTo?: string;
  logger: Logger;
}

/**
 * The stay card partner API under /api/partner/v1/, for partners' servers. The key in the
 * Authorization header names the partner in the registry (suspended ones are refused); the buyer's emailed code approves a redemption.
 */
export function createPartnerHandlers(deps: Deps) {
  const { vouchers, mailer, replyTo, logger } = deps;
  const limit = new RateLimiter(REQUESTS_PER_MINUTE, 60_000);

  /** The registry hashes the key and looks the hash up; only an active partner is found. */
  async function partnerOf(request: Request): Promise<string | null> {
    const token = /^Bearer +(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!token) return null;
    return (await deps.partners.authenticate(token))?.name ?? null;
  }

  async function guarded(
    request: Request,
    work: (partner: string) => Promise<Response>,
  ): Promise<Response> {
    try {
      const partner = await partnerOf(request);
      if (!partner) return partnerError("unauthorized");
      const wait = limit.hit(partner);
      if (wait) return partnerError("too_many", { "Retry-After": String(wait) });
      return await work(partner);
    } catch (error) {
      logger.error("Partner request failed", {
        error: error instanceof Error ? error.message : String(error),
      });
      return partnerError("unavailable");
    }
  }

  /** The JSON body, or null when it is not as described. */
  async function read<T>(request: Request, schema: z.ZodType<T>): Promise<T | null> {
    if (!isJson(request)) return null;
    const text = await readLimited(request, MAX_BODY_BYTES);
    if (text === null) return null;
    try {
      return schema.safeParse(JSON.parse(text)).data ?? null;
    } catch {
      return null;
    }
  }

  const isId = (id: string) => z.uuid().safeParse(id).success;

  return {
    start: (request: Request) =>
      guarded(request, async (partner) => {
        const body = await read(request, startSchema);
        if (!body) return partnerError("invalid_request");
        const started = await vouchers.startRedemption(partner, body.serial);
        if (started === "unavailable") return partnerError("card_unavailable");
        if (typeof started === "string") return partnerError(started);
        const { id, code, amount, voucher } = started;
        try {
          await mailer.send(redemptionEmail(voucher, { partner, amount, code }, replyTo));
        } catch (error) {
          logger.error("Redemption code email failed", {
            redemptionId: id,
            error: error instanceof Error ? error.message : String(error),
          });
          await vouchers.expireRedemption(id);
          return partnerError("email_failed");
        }
        return answer(201, unapproved(started, "pending"));
      }),

    confirm: (request: Request, redemptionId: string) =>
      guarded(request, async (partner) => {
        const body = await read(request, confirmSchema);
        if (!body) return partnerError("invalid_request");
        if (!isId(redemptionId)) return partnerError("not_found");
        const result = await vouchers.confirmRedemption(
          partner,
          redemptionId.toLowerCase(),
          body.code,
          body.reference,
        );
        if (result === "unavailable") return partnerError("card_unavailable");
        if (typeof result === "string") return partnerError(result);
        logger.info("Stay card redemption confirmed", {
          redemptionId: result.id,
          orderId: result.orderId,
          partner,
          amount: result.amount,
        });
        return answer(200, approved(result));
      }),

    find: (request: Request, redemptionId: string) =>
      guarded(request, async (partner) => {
        const found = isId(redemptionId)
          ? await vouchers.findRedemption(partner, redemptionId.toLowerCase())
          : null;
        if (!found) return partnerError("not_found");
        return answer(
          200,
          found.status === "approved" ? approved(found) : unapproved(found, found.status),
        );
      }),
  };
}
