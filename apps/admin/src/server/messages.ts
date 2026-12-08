import { randomUUID } from "node:crypto";

import type { EmailTarget, SentEmail } from "@dune-prime/core/domain/message";
import type { EmailMessage, Logger, Mailer, SentEmailRepository } from "@dune-prime/core/ports";

/** Sends the panel's emails and keeps a record of each. A failure is answered, never thrown. */
export class Messenger {
  constructor(
    private readonly sent: SentEmailRepository,
    private readonly logger: Logger,
    /** Where the recipient's reply goes. */
    readonly replyTo: string,
    /** Left out while no mail provider is configured. */
    private readonly mailer?: Mailer,
  ) {}

  get ready(): boolean {
    return Boolean(this.mailer);
  }

  history(target: EmailTarget, targetIds: string[]): Promise<SentEmail[]> {
    return this.sent.list(target, targetIds);
  }

  /** True when the mail provider accepted it. */
  async send(
    about: { target: EmailTarget; targetId: string; message: string; sentBy: string },
    email: EmailMessage,
  ): Promise<boolean> {
    let failed = !this.mailer;
    try {
      await this.mailer?.send(email);
    } catch (error) {
      failed = true;
      this.report("Email from the panel failed", about, error);
    }
    try {
      await this.sent.add({
        ...about,
        id: randomUUID(),
        subject: email.subject,
        sentAt: new Date().toISOString(),
        failed,
      });
    } catch (error) {
      this.report("Could not record an email from the panel", about, error);
    }
    return !failed;
  }

  private report(message: string, about: { targetId: string }, error: unknown) {
    this.logger.error(message, {
      id: about.targetId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
