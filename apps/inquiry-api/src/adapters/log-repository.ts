import type { InquiryRecord } from "../domain/inquiry.js";
import type { InquiryQuery, InquiryRepository, Logger, StoredInquiry } from "../ports.js";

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

  async list({ status, limit, offset }: InquiryQuery) {
    const matching = this.rows.map((r) => r.record).filter((r) => !status || r.status === status);
    return {
      inquiries: matching.reverse().slice(offset, offset + limit),
      total: matching.length,
    };
  }

  async update(id: string, change: { status?: InquiryRecord["status"]; owner?: string }) {
    const record = this.rows.find((r) => r.record.id === id)?.record;
    if (!record) return false;
    if (change.status) record.status = change.status;
    if (change.owner) record.owner = { name: change.owner };
    return true;
  }
}
