import { ConsoleLogger } from "./adapters/logger";
import { LogMailer, ResendMailer, SmtpMailer } from "./adapters/mail";
import { AllowAllGuard, TurnstileGuard } from "./adapters/turnstile";
import type { AppConfig } from "./config";
import { createStorage } from "./storage";
import type { InquiryRepository, Logger, Mailer, SpamGuard } from "./ports";
import type { AuthService } from "./services/AuthService";
import { InquiryService } from "./services/InquiryService";

export interface Container {
  config: AppConfig;
  logger: Logger;
  repository: InquiryRepository;
  mailer: Mailer;
  spamGuard: SpamGuard;
  inquiries: InquiryService;
  auth: AuthService;
}

/** Wires adapters from configuration: real integrations when configured, logging otherwise. */
export function buildContainer(config: AppConfig): Container {
  const logger = new ConsoleLogger(config.env === "production");

  const { repository, auth } = createStorage(config, logger);

  const mailer: Mailer = config.mail.resendApiKey
    ? new ResendMailer(config.mail.resendApiKey, config.mail.from)
    : config.mail.smtp
      ? new SmtpMailer(config.mail.smtp, config.mail.from)
      : new LogMailer(logger);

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

  return { config, logger, repository, mailer, spamGuard, inquiries, auth };
}

export function integrationNames(c: Container): Record<string, string> {
  return {
    storage: c.repository.name,
    email: c.mailer.name,
    spam: c.spamGuard.name,
  };
}
