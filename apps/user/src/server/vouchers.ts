import { z } from "zod";

import { purchaseEmail } from "@dune-prime/core/domain/emails";
import { SUPPORTED_LOCALES, type SupportedLocale } from "@dune-prime/core/domain/inquiry";
import {
  balanceOf,
  checkoutSchema,
  dubaiDate,
  stayRequestSchema,
  textFor,
  voucherState,
  type Voucher,
} from "@dune-prime/core/domain/voucher";
import { BadSignatureError, type Logger, type Mailer } from "@dune-prime/core/ports";
import { RateLimiter } from "@dune-prime/core/security/rateLimit";
import type { AuthService } from "@dune-prime/core/services/AuthService";
import type { VoucherService } from "@dune-prime/core/services/VoucherService";

import { localizedPath } from "../lib/i18n/routes";
import type { ProductList, ProductView, VoucherView } from "../lib/vouchers";
import { readLimited, reply } from "./http";
import { memberRequests } from "./member-requests";

const MAX_EVENT_BYTES = 512 * 1024;

const orderSchema = z.object({ orderId: z.uuid() });
const withdrawSchema = z.object({ orderId: z.uuid(), stayId: z.uuid() });

interface Deps {
  auth: AuthService;
  vouchers: VoucherService;
  mailer: Mailer;
  replyTo?: string;
  /** Public origin for payment returns and emails; never taken from the request. */
  siteUrl: string;
  logger: Logger;
  secureCookies: boolean;
  /** The webhook also carries room bookings: true when the message was one of theirs. */
  bookingMessage?: (body: string, signature: string) => Promise<boolean>;
}

const localeOf = (request: Request): SupportedLocale => {
  const value = new URL(request.url).searchParams.get("locale");
  return SUPPORTED_LOCALES.find((locale) => locale === value) ?? "en";
};

/**
 * Stay vouchers: the public list, purchase, a member's vouchers and date requests under
 * /api/vouchers/, and Stripe's messages at /api/stripe/webhook/.
 * Everything but the list and the webhook needs a signed-in member.
 */
export function createVoucherHandlers(deps: Deps) {
  const { vouchers, mailer, replyTo, siteUrl, logger } = deps;
  const { guarded, member, post } = memberRequests(deps);
  const checkouts = new RateLimiter(10, 15 * 60_000);
  const confirms = new RateLimiter(20, 15 * 60_000);
  const requests = new RateLimiter(20, 60 * 60_000);

  /** In the background: the voucher exists whether or not the email gets through. */
  function announce(voucher: Voucher | null): void {
    if (!voucher) return;
    const link = `${siteUrl}${localizedPath(voucher.locale, "account")}`;
    mailer.send(purchaseEmail(voucher, link, replyTo)).catch((error: unknown) => {
      logger.error("Purchase email failed", {
        orderId: voucher.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  }

  function view(voucher: Voucher, locale: SupportedLocale): VoucherView {
    const { name, terms } = textFor(voucher.texts, locale);
    const state = voucherState(voucher, dubaiDate(new Date()));
    return {
      id: voucher.id,
      serial: voucher.serial ?? "",
      name,
      terms,
      value: voucher.value,
      balance: balanceOf(voucher),
      refunded: voucher.refunded,
      validUntil: voucher.validUntil ?? "",
      state: state === "pending" ? "active" : state,
      stays: voucher.stays.map(({ id, checkIn, nights, status, amount }) => ({
        id,
        checkIn,
        nights,
        status,
        amount: status === "confirmed" ? amount : 0,
      })),
      redemptions: voucher.redemptions.map(({ id, partner, amount, approvedAt }) => ({
        id,
        partner,
        amount,
        approvedAt,
      })),
    };
  }

  return {
    products: (request: Request) =>
      guarded("/api/vouchers/products", async () => {
        const locale = localeOf(request);
        const listed: ProductView[] = (await vouchers.products())
          .filter((product) => product.published)
          .map((product) => ({
            id: product.id,
            version: product.updatedAt,
            value: product.value,
            validMonths: product.validMonths,
            ...textFor(product.texts, locale),
          }));
        const user = vouchers.selling ? await member(request) : null;
        const list: ProductList = {
          products: listed,
          purchaseOpen: vouchers.selling,
          refundUsed: user ? await vouchers.hasPolicyRefund(user.id) : false,
        };
        return reply(200, list);
      }),

    checkout: (request: Request) =>
      guarded("/api/vouchers/checkout", async () => {
        const read = await post(request, checkoutSchema, checkouts);
        if (read instanceof Response) return read;
        const { locale } = read.data;
        const result = await vouchers.checkout(read.user, read.data, (orderId) => ({
          successUrl: `${siteUrl}${localizedPath(locale, "account")}?order=${orderId}`,
          cancelUrl: `${siteUrl}${localizedPath(locale, "vouchers")}`,
        }));
        if (result === "closed") return reply(503, { error: "unavailable" });
        if (result === "changed") return reply(409, { error: "changed" });
        if (result === "limit") return reply(409, { error: "daily_limit" });
        return reply(200, { url: result.url });
      }),

    confirm: (request: Request) =>
      guarded("/api/vouchers/confirm", async () => {
        const read = await post(request, orderSchema, confirms);
        if (read instanceof Response) return read;
        announce(await vouchers.confirm(read.user.id, read.data.orderId));
        return reply(200, {});
      }),

    mine: (request: Request) =>
      guarded("/api/vouchers/mine", async () => {
        const user = await member(request);
        if (!user) return reply(401, { error: "signed_out" });
        const locale = localeOf(request);
        const list = await vouchers.myVouchers(user.id);
        return reply(200, {
          today: dubaiDate(new Date()),
          vouchers: list.map((voucher) => view(voucher, locale)),
        });
      }),

    requestStay: (request: Request) =>
      guarded("/api/vouchers/stays", async () => {
        const read = await post(request, stayRequestSchema, requests);
        if (read instanceof Response) return read;
        const added = await vouchers.requestStay(read.user.id, read.data);
        return added ? reply(201, {}) : reply(409, { error: "not_available" });
      }),

    withdrawStay: (request: Request) =>
      guarded("/api/vouchers/stays/withdraw", async () => {
        const read = await post(request, withdrawSchema, requests);
        if (read instanceof Response) return read;
        const { orderId, stayId } = read.data;
        const done = await vouchers.withdrawStay(read.user.id, orderId, stayId);
        return done ? reply(200, {}) : reply(409, { error: "not_available" });
      }),

    /** Stripe retries anything but a 2xx answer, so a database failure loses nothing. */
    webhook: (request: Request) =>
      guarded("/api/stripe/webhook", async () => {
        const signature = request.headers.get("stripe-signature");
        if (!signature || !vouchers.selling) return reply(400, { error: "invalid" });
        const body = await readLimited(request, MAX_EVENT_BYTES);
        if (body === null) return reply(413, { error: "too_large" });
        let issued: Voucher | null;
        try {
          if (await deps.bookingMessage?.(body, signature)) return reply(200, {});
          issued = await vouchers.receive(body, signature);
        } catch (error) {
          if (error instanceof BadSignatureError) return reply(400, { error: "invalid" });
          throw error;
        }
        announce(issued);
        return reply(200, {});
      }),
  };
}
