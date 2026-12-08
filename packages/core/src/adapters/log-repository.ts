import type { InquiryRecord } from "../domain/inquiry";
import type { InquiryQuery, InquiryRepository, Logger } from "../ports";

/** Development fallback: keeps inquiries in memory and logs them. Never used in production. */
export class LogInquiryRepository implements InquiryRepository {
  readonly name = "log";
  private readonly rows: InquiryRecord[] = [];

  constructor(private readonly logger: Logger) {}

  async save(record: InquiryRecord): Promise<void> {
    this.rows.push(record);
    this.logger.info("Inquiry stored (log repository: not persisted)", {
      id: record.id,
      type: record.type,
    });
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
