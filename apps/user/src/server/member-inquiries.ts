import { randomUUID } from "node:crypto";

import { SUPPORTED_LOCALES } from "@dune-prime/core/domain/inquiry";
import { memberInquirySchema } from "@dune-prime/core/domain/member-inquiry";
import { dubaiDate, textFor } from "@dune-prime/core/domain/voucher";
import type { Logger, MemberInquiryRepository } from "@dune-prime/core/ports";
import { RateLimiter } from "@dune-prime/core/security/rateLimit";
import type { AuthService } from "@dune-prime/core/services/AuthService";
import type { VoucherService } from "@dune-prime/core/services/VoucherService";

import type { MemberInquiryList } from "../lib/member-inquiries";
import { reply } from "./http";
import { memberRequests } from "./member-requests";

interface Deps {
  auth: AuthService;
  vouchers: VoucherService;
  memberInquiries: MemberInquiryRepository;
  logger: Logger;
  secureCookies: boolean;
}

const PATH = "/api/member-inquiries";

/**
 * One-to-one inquiries of a signed-in member, at /api/member-inquiries/. The answer is read
 * here: nothing is emailed. Does not depend on cards being on sale.
 */
export function createMemberInquiryHandlers(deps: Deps) {
  const { vouchers, memberInquiries } = deps;
  const { guarded, member, post } = memberRequests(deps);
  const sends = new RateLimiter(10, 60 * 60_000);

  return {
    list: (request: Request) =>
      guarded(PATH, async () => {
        const user = await member(request);
        if (!user) return reply(401, { error: "signed_out" });
        const wanted = new URL(request.url).searchParams.get("locale");
        const locale = SUPPORTED_LOCALES.find((l) => l === wanted) ?? "en";
        const [cards, inquiries] = await Promise.all([
          vouchers.myVouchers(user.id),
          memberInquiries.listByUser(user.id),
        ]);
        const serials = new Map(cards.map((card) => [card.id, card.serial ?? ""]));
        const list: MemberInquiryList = {
          cards: cards.map((card) => ({
            id: card.id,
            serial: card.serial ?? "",
            name: textFor(card.texts, locale).name,
          })),
          inquiries: inquiries.map((inquiry) => ({
            id: inquiry.id,
            sentOn: dubaiDate(new Date(inquiry.createdAt)),
            cardSerial: (inquiry.orderId && serials.get(inquiry.orderId)) || "",
            message: inquiry.message,
            answer: inquiry.answer ?? "",
          })),
        };
        return reply(200, list);
      }),

    send: (request: Request) =>
      guarded(PATH, async () => {
        const read = await post(request, memberInquirySchema, sends);
        if (read instanceof Response) return read;
        const { orderId, message } = read.data;
        const id = orderId?.toLowerCase();
        // Only a card of this member can be named.
        if (id && !(await vouchers.myVouchers(read.user.id)).some((card) => card.id === id)) {
          return reply(409, { error: "not_available" });
        }
        await memberInquiries.add({
          id: randomUUID(),
          userId: read.user.id,
          orderId: id,
          message,
          createdAt: new Date().toISOString(),
        });
        return reply(201, {});
      }),
  };
}
