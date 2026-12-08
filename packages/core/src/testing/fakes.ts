import type { InquiryRecord } from "../domain/inquiry";
import type {
  EmailMessage,
  InquiryQuery,
  InquiryRepository,
  Logger,
  Mailer,
  SpamGuard,
} from "../ports";

export class FakeRepository implements InquiryRepository {
  readonly name = "fake";
  rows: InquiryRecord[] = [];
  failNextSave = false;

  async save(record: InquiryRecord): Promise<void> {
    if (this.failNextSave) {
      this.failNextSave = false;
      throw new Error("database down");
    }
    this.rows.push(record);
  }

  async find(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }

  async list({ status, limit, offset }: InquiryQuery) {
    const matching = this.rows.filter((r) => !status || r.status === status);
    return {
      inquiries: matching.reverse().slice(offset, offset + limit),
      total: matching.length,
    };
  }

  async update(id: string, change: { status?: InquiryRecord["status"]; owner?: string }) {
    const record = this.rows.find((r) => r.id === id);
    if (!record) return false;
    if (change.status) record.status = change.status;
    if (change.owner) record.owner = { name: change.owner };
    return true;
  }

  /** Nothing here outlives the process. */
  async deleteExpired() {
    return 0;
  }
}

export class FakeMailer implements Mailer {
  readonly name = "fake";
  sent: EmailMessage[] = [];
  fail = false;

  async send(message: EmailMessage): Promise<void> {
    if (this.fail) throw new Error("mail down");
    this.sent.push(message);
  }
}

export class FakeGuard implements SpamGuard {
  readonly name = "fake";
  constructor(public allow = true) {}

  async verify(): Promise<boolean> {
    return this.allow;
  }
}

export const silentLogger: Logger = { info() {}, warn() {}, error() {} };

/** A valid payload exactly as the website sends it. */
export function websitePayload(overrides: Record<string, unknown> = {}) {
  return {
    name: "  Sara Kim ",
    email: "Sara@Example.com",
    type: "investor",
    phone: "+971 501234567",
    message: "Interested in the reporting.",
    locale: "ko",
    consentAt: "2026-11-16T09:12:00.000Z",
    submittedAt: "2026-11-16T09:12:30.000Z",
    source: {
      page: "/ko/",
      referrer: "https://www.linkedin.com/",
      utm: { source: "linkedin", campaign: "launch" },
    },
    ...overrides,
  };
}
