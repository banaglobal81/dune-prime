import "server-only";

import { createGoogleProvider } from "@dune-prime/core/adapters/google";
import { loadConfig } from "@dune-prime/core/config";
import { buildContainer, integrationNames } from "@dune-prime/core/container";

import { siteConfig } from "@/config/site";

import { createAuthHandlers } from "./auth";
import { createBookingHandlers } from "./bookings";
import { createGoogleHandlers } from "./google";
import { createInquiryHandler } from "./inquiries";
import { createMemberInquiryHandlers } from "./member-inquiries";
import { createPartnerHandlers } from "./partner";
import { createVoucherHandlers } from "./vouchers";

async function start() {
  const config = loadConfig();
  const container = buildContainer(config);
  try {
    await container.repository.init?.();
  } catch (error) {
    await container.repository.close?.().catch(() => undefined);
    throw error;
  }
  const secureCookies = config.env === "production";
  const google = config.google && {
    provider: createGoogleProvider(config.google),
    clientSecret: config.google.clientSecret,
  };
  const bookings = createBookingHandlers({
    auth: container.auth,
    bookings: container.bookings,
    mailer: container.mailer,
    replyTo: config.mail.replyTo,
    teamEmail: config.mail.replyTo ?? "hello@dunepr.com",
    siteUrl: siteConfig.url,
    logger: container.logger,
    secureCookies,
  });
  return {
    bookings,
    handleInquiry: createInquiryHandler({
      inquiries: container.inquiries,
      rateLimit: config.rateLimit,
      logger: container.logger,
    }),
    accounts: {
      ...createAuthHandlers({
        auth: container.auth,
        spamGuard: container.spamGuard,
        mailer: container.mailer,
        replyTo: config.mail.replyTo,
        siteUrl: siteConfig.url,
        logger: container.logger,
        secureCookies,
      }),
      ...createGoogleHandlers({
        auth: container.auth,
        google,
        siteUrl: siteConfig.url,
        logger: container.logger,
        secureCookies,
      }),
    },
    vouchers: createVoucherHandlers({
      bookingMessage: bookings.receive,
      auth: container.auth,
      vouchers: container.vouchers,
      mailer: container.mailer,
      replyTo: config.mail.replyTo,
      siteUrl: siteConfig.url,
      logger: container.logger,
      secureCookies,
    }),
    partner: createPartnerHandlers({
      partners: container.partners,
      vouchers: container.vouchers,
      mailer: container.mailer,
      replyTo: config.mail.replyTo,
      logger: container.logger,
    }),
    memberInquiries: createMemberInquiryHandlers({
      auth: container.auth,
      vouchers: container.vouchers,
      memberInquiries: container.memberInquiries,
      logger: container.logger,
      secureCookies,
    }),
    integrations: integrationNames(container),
    async deleteExpiredInquiries() {
      const deleted = await container.repository.deleteExpired(new Date());
      container.logger.info("Inquiry retention ran", { deleted });
    },
  };
}

// Kept on globalThis so every route shares one connection pool and one set of rate limits.
const holder = globalThis as typeof globalThis & { duneRuntime?: ReturnType<typeof start> };

/** Database and services, prepared on first use. A failed start is tried again next time. */
export function runtime(): ReturnType<typeof start> {
  return (holder.duneRuntime ??= start().catch((error: unknown) => {
    // Callers answer 503; the reason (a variable, the database) is only visible here.
    console.error("Server start-up failed:", error instanceof Error ? error.message : error);
    holder.duneRuntime = undefined;
    throw error;
  }));
}
