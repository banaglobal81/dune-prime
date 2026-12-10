import "server-only";

import { ConsoleLogger } from "@dune-prime/core/adapters/logger";
import { StripeRefunds } from "@dune-prime/core/adapters/stripe";
import { loadConfig } from "@dune-prime/core/config";
import { createMailer } from "@dune-prime/core/container";
import { BookingService } from "@dune-prime/core/services/BookingService";
import { PartnerService } from "@dune-prime/core/services/PartnerService";
import { VoucherService } from "@dune-prime/core/services/VoucherService";
import { createStorage } from "@dune-prime/core/storage";

import { BookingRefunds } from "./booking-refunds";
import { Messenger } from "./messages";
import { AdminPanel } from "./panel";
import { Refunds } from "./refunds";

async function start() {
  const config = loadConfig();
  const logger = new ConsoleLogger(config.env === "production");
  const storage = createStorage(config, logger);
  const { repository, auth, vouchers, sentEmails, memberInquiries } = storage;
  const partners = new PartnerService(storage.partners, vouchers, logger);
  // No payment gateway here: nothing is sold in the panel. Refunds have their own key.
  const voucherService = new VoucherService(vouchers, logger);
  const mailer = createMailer(config, logger);
  const messenger = new Messenger(
    sentEmails,
    logger,
    config.mail.replyTo ?? "hello@dunepr.com",
    // Without a provider the panel says "not sent" instead of pretending.
    mailer.name === "log" ? undefined : mailer,
  );
  const refundGateway = config.stripeRefundKey
    ? new StripeRefunds(config.stripeRefundKey)
    : undefined;
  const refunds = new Refunds(voucherService, logger, refundGateway);
  const bookingService = new BookingService(storage.bookings, logger);
  const bookingRefunds = new BookingRefunds(bookingService, logger, refundGateway);
  try {
    await repository.init?.();
    await auth.bootstrapAdmin(config.firstAdmin);
  } catch (error) {
    await repository.close?.().catch(() => undefined);
    throw error;
  }
  const panel = new AdminPanel(
    auth,
    repository,
    voucherService,
    messenger,
    refunds,
    memberInquiries,
    partners,
    bookingService,
    bookingRefunds,
    logger,
  );
  return { panel, storage: repository.name };
}

// Kept on globalThis so every route shares one connection pool and one set of rate limits.
const holder = globalThis as typeof globalThis & { duneAdmin?: ReturnType<typeof start> };

/** Database and services, prepared on first use. A failed start is tried again next time. */
export function runtime(): ReturnType<typeof start> {
  return (holder.duneAdmin ??= start().catch((error: unknown) => {
    // /health answers 503; the reason (a variable, the database) is only visible here.
    console.error("Server start-up failed:", error instanceof Error ? error.message : error);
    holder.duneAdmin = undefined;
    throw error;
  }));
}
