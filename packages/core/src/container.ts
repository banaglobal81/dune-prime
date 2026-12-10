import { ConsoleLogger } from "./adapters/logger";
import { LogMailer, ResendMailer, SmtpMailer } from "./adapters/mail";
import { StripeGateway } from "./adapters/stripe";
import { AllowAllGuard, TurnstileGuard } from "./adapters/turnstile";
import type { AppConfig } from "./config";
import { createStorage } from "./storage";
import type {
  InquiryRepository,
  Logger,
  Mailer,
  MemberInquiryRepository,
  SpamGuard,
} from "./ports";
import type { AuthService } from "./services/AuthService";
import { BookingService } from "./services/BookingService";
import { InquiryService } from "./services/InquiryService";
import { PartnerService } from "./services/PartnerService";
import { VoucherService } from "./services/VoucherService";

export interface Container {
  config: AppConfig;
  logger: Logger;
  repository: InquiryRepository;
  mailer: Mailer;
  spamGuard: SpamGuard;
  inquiries: InquiryService;
  auth: AuthService;
  vouchers: VoucherService;
  bookings: BookingService;
  partners: PartnerService;
  memberInquiries: MemberInquiryRepository;
  /** "stripe", or "none" when vouchers cannot be bought. */
  payments: string;
}

/** The configured mail provider, otherwise one that only logs. */
export function createMailer(config: AppConfig, logger: Logger): Mailer {
  const { resendApiKey, smtp, from } = config.mail;
  if (resendApiKey) return new ResendMailer(resendApiKey, from);
  return smtp ? new SmtpMailer(smtp, from) : new LogMailer(logger);
}

/** Wires adapters from configuration: real integrations when configured, logging otherwise. */
export function buildContainer(config: AppConfig): Container {
  const logger = new ConsoleLogger(config.env === "production");

  const storage = createStorage(config, logger);
  const { repository, auth, memberInquiries } = storage;
  const gateway = config.stripe && new StripeGateway(config.stripe);
  const vouchers = new VoucherService(storage.vouchers, logger, gateway);

  const bookings = new BookingService(storage.bookings, logger, gateway);

  const partners = new PartnerService(storage.partners, storage.vouchers, logger);
  const mailer = createMailer(config, logger);

  const spamGuard: SpamGuard = config.turnstileSecret
    ? new TurnstileGuard(config.turnstileSecret)
    : new AllowAllGuard();

  const inquiries = new InquiryService({
    repository,
    mailer,
    spamGuard,
    owners: config.owners,
    replyTo: config.mail.replyTo,
    logger,
  });

  if (config.env === "production") {
    const missing = [
      mailer.name === "log" && "email",
      spamGuard.name === "none" && "Turnstile",
    ].filter(Boolean);
    if (missing.length) logger.warn("Running without some integrations", { missing });
  }

  const payments = gateway ? "stripe" : "none";
  return {
    config,
    logger,
    repository,
    mailer,
    spamGuard,
    inquiries,
    auth,
    vouchers,
    bookings,
    partners,
    memberInquiries,
    payments,
  };
}

export function integrationNames(c: Container): Record<string, string> {
  return {
    storage: c.repository.name,
    email: c.mailer.name,
    spam: c.spamGuard.name,
    payments: c.payments,
  };
}
