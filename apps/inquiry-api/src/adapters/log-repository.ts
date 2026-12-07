import type { InquiryRecord } from "../domain/inquiry.js";
import type { InquiryRepository, Logger, StoredInquiry } from "../ports.js";

/** Development fallback: keeps inquiries in memory and logs them. Never used in production. */
export class LogInquiryRepository implements InquiryRepository {
  readonly name = "log";
  private readonly rows: StoredInquiry[] = [];

  constructor(private readonly logger: Logger) {}

  async save(record: InquiryRecord): Promise<void> {
    this.rows.push({ record });
    this.logger.info("Inquiry stored (log repository: not persisted)", {
      id: record.id,
      type: record.type,
    });
  }

  async findOverdue(receivedBefore: Date): Promise<StoredInquiry[]> {
    return this.rows.filter(
      (row) =>
        row.record.status === "New" &&
        !row.reminderSentAt &&
        new Date(row.record.receivedAt) < receivedBefore,
    );
  }

  async markReminded(inquiry: StoredInquiry, at: Date): Promise<void> {
    inquiry.reminderSentAt = at.toISOString();
  }
}
