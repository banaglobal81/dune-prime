import { ConsoleLogger } from "./adapters/logger";
import { LogMailer, ResendMailer, SmtpMailer } from "./adapters/mail";
import { AllowAllGuard, TurnstileGuard } from "./adapters/turnstile";
import { LogWhatsAppSender, WhatsAppCloudSender } from "./adapters/whatsapp";
import type { AppConfig } from "./config";
import { createStorage } from "./storage";
import type { InquiryRepository, Logger, Mailer, SpamGuard, WhatsAppSender } from "./ports";
import { InquiryService } from "./services/InquiryService";
import { ReminderService } from "./services/ReminderService";
import { TeamNotifier } from "./services/TeamNotifier";

export interface Container {
  config: AppConfig;
  logger: Logger;
  repository: InquiryRepository;
  mailer: Mailer;
  whatsapp: WhatsAppSender;
  spamGuard: SpamGuard;
  notifier: TeamNotifier;
  inquiries: InquiryService;
  reminders: ReminderService;
}

/** Wires adapters from configuration: real integrations when configured, logging otherwise. */
export function buildContainer(config: AppConfig): Container {
  const logger = new ConsoleLogger(config.env === "production");

  const { repository } = createStorage(config, logger);

  const mailer: Mailer = config.mail.resendApiKey
    ? new ResendMailer(config.mail.resendApiKey, config.mail.from)
    : config.mail.smtp
      ? new SmtpMailer(config.mail.smtp, config.mail.from)
      : new LogMailer(logger);

  const whatsapp: WhatsAppSender = config.whatsapp
    ? new WhatsAppCloudSender(config.whatsapp)
    : new LogWhatsAppSender(logger);

  const spamGuard: SpamGuard = config.turnstileSecret
    ? new TurnstileGuard(config.turnstileSecret)
    : new AllowAllGuard();

  const notifier = new TeamNotifier(mailer, whatsapp, config.team, logger);

  const inquiries = new InquiryService({
    repository,
    mailer,
    notifier,
    spamGuard,
    owners: config.owners,
    replyTo: config.mail.replyTo,
    logger,
  });

  const reminders = new ReminderService(repository, notifier, config.reminderAfterHours, logger);

  if (config.env === "production") {
    const missing = [
      mailer.name === "log" && "email",
      spamGuard.name === "none" && "Turnstile",
    ].filter(Boolean);
    if (missing.length) logger.warn("Running without some integrations", { missing });
  }

  return {
    config,
    logger,
    repository,
    mailer,
    whatsapp,
    spamGuard,
    notifier,
    inquiries,
    reminders,
  };
}

export function integrationNames(c: Container): Record<string, string> {
  return {
    storage: c.repository.name,
    email: c.mailer.name,
    whatsapp: c.whatsapp.name,
    spam: c.spamGuard.name,
  };
}
