import { setTimeout as sleep } from "node:timers/promises";

import { JWT } from "google-auth-library";

import { errorMessage } from "./logger.js";
import {
  INQUIRER_TYPE_LABELS,
  INQUIRER_TYPES,
  describeSource,
  normalizeLocale,
  type InquirerType,
  type InquiryRecord,
  type InquiryStatus,
} from "../domain/inquiry.js";
import type { InquiryRepository, Logger, StoredInquiry } from "../ports.js";

/**
 * Sheet layout. The first ten columns follow the Developer Handoff v4.4 (page 6), with
 * "Phone" in place of "Timing" (review #1, 2026-11-17);
 * the rest support the pipeline. Row 1 holds these headers (written automatically
 * when the tab is empty). The team edits "Status" and "Owner" by hand.
 */
export const SHEET_COLUMNS = [
  "Date",
  "Name",
  "Email",
  "Type",
  "Phone",
  "Message",
  "Consent time",
  "Source (UTM)",
  "Status",
  "Owner",
  "Locale",
  "Page",
  "Referrer",
  "ID",
  "Reminder sent",
] as const;

const COL = Object.fromEntries(SHEET_COLUMNS.map((name, index) => [name, index])) as Record<
  (typeof SHEET_COLUMNS)[number],
  number
>;
const LAST_COLUMN = String.fromCharCode("A".charCodeAt(0) + SHEET_COLUMNS.length - 1);
const REMINDER_COLUMN = String.fromCharCode("A".charCodeAt(0) + COL["Reminder sent"]);

/** Waits before the 2nd and 3rd attempt of a Sheets call that failed temporarily. */
const RETRY_DELAYS_MS: readonly number[] = [300, 1_000];

interface SheetsConfig {
  sheetId: string;
  tab: string;
  clientEmail: string;
  privateKey: string;
}

/** Stores inquiries as rows in a shared Google Sheet via the Sheets REST API. */
export class GoogleSheetsInquiryRepository implements InquiryRepository {
  readonly name = "google-sheets";
  private readonly auth: JWT;
  private headerChecked = false;

  constructor(
    private readonly config: SheetsConfig,
    private readonly logger: Logger,
    private readonly retryDelaysMs: readonly number[] = RETRY_DELAYS_MS,
  ) {
    this.auth = new JWT({
      email: config.clientEmail,
      key: config.privateKey,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
  }

  async save(record: InquiryRecord): Promise<void> {
    await this.ensureHeader();
    // RAW: values are stored as typed text, so input like "=HYPERLINK(...)" is never run as a formula.
    await this.call(
      `values/${this.range(`A:${LAST_COLUMN}`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      {
        method: "POST",
        body: { values: [this.toRow(record)] },
      },
    );
  }

  async findOverdue(receivedBefore: Date): Promise<StoredInquiry[]> {
    const data = await this.call<{ values?: string[][] }>(
      `values/${this.range(`A2:${LAST_COLUMN}`)}`,
    );
    const rows = data.values ?? [];
    const overdue: StoredInquiry[] = [];
    rows.forEach((row, index) => {
      const status = (row[COL.Status] ?? "").trim();
      const reminded = (row[COL["Reminder sent"]] ?? "").trim();
      const received = new Date(row[COL.Date] ?? "");
      if (status !== "New" || reminded || Number.isNaN(received.getTime())) return;
      if (received >= receivedBefore) return;
      overdue.push({ rowNumber: index + 2, record: this.fromRow(row) });
    });
    return overdue;
  }

  async markReminded(inquiry: StoredInquiry, at: Date): Promise<void> {
    const cell = this.range(`${REMINDER_COLUMN}${inquiry.rowNumber}`);
    await this.call(`values/${cell}?valueInputOption=RAW`, {
      method: "PUT",
      body: { values: [[at.toISOString()]] },
    });
  }

  private async ensureHeader(): Promise<void> {
    if (this.headerChecked) return;
    const data = await this.call<{ values?: string[][] }>(`values/${this.range("A1:A1")}`);
    if (!data.values?.[0]?.[0]) {
      await this.call(`values/${this.range(`A1:${LAST_COLUMN}1`)}?valueInputOption=RAW`, {
        method: "PUT",
        body: { values: [[...SHEET_COLUMNS]] },
      });
      this.logger.info("Wrote inquiry sheet header row");
    }
    this.headerChecked = true;
  }

  private toRow(record: InquiryRecord): string[] {
    const row: string[] = new Array(SHEET_COLUMNS.length).fill("");
    row[COL.Date] = record.receivedAt;
    row[COL.Name] = record.name;
    row[COL.Email] = record.email;
    row[COL.Type] = INQUIRER_TYPE_LABELS[record.type];
    row[COL.Phone] = record.phone;
    row[COL.Message] = record.message;
    row[COL["Consent time"]] = record.consentAt;
    row[COL["Source (UTM)"]] = describeSource(record.source);
    row[COL.Status] = record.status;
    row[COL.Owner] = record.owner.name;
    row[COL.Locale] = record.locale;
    row[COL.Page] = record.source.page;
    row[COL.Referrer] = record.source.referrer;
    row[COL.ID] = record.id;
    return row;
  }

  private fromRow(row: string[]): InquiryRecord {
    const cell = (name: (typeof SHEET_COLUMNS)[number]) => row[COL[name]] ?? "";
    const typeLabel = cell("Type");
    const type =
      (INQUIRER_TYPES.find((t) => INQUIRER_TYPE_LABELS[t] === typeLabel) as
        InquirerType | undefined) ?? "other";
    return {
      id: cell("ID"),
      receivedAt: cell("Date"),
      name: cell("Name"),
      email: cell("Email"),
      type,
      phone: cell("Phone"),
      message: cell("Message"),
      locale: normalizeLocale(cell("Locale")),
      consentAt: cell("Consent time"),
      source: { page: cell("Page"), referrer: cell("Referrer"), utm: {} },
      status: cell("Status") as InquiryStatus,
      owner: { name: cell("Owner") },
    };
  }

  private range(a1: string): string {
    return encodeURIComponent(`'${this.config.tab.replace(/'/g, "''")}'!${a1}`);
  }

  /**
   * Calls the Sheets API, retrying when Google is briefly unavailable (429 / 5xx)
   * or the connection drops. One wait per entry in `retryDelaysMs`.
   */
  private async call<T = unknown>(
    path: string,
    init?: { method: string; body: unknown },
  ): Promise<T> {
    const method = init?.method ?? "GET";
    for (let attempt = 1; ; attempt += 1) {
      const delay = this.retryDelaysMs[attempt - 1];
      const { token } = await this.auth.getAccessToken();
      if (!token) throw new Error("Google auth returned no access token");

      let response: Response;
      try {
        response = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${this.config.sheetId}/${path}`,
          {
            method,
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: init ? JSON.stringify(init.body) : undefined,
            signal: AbortSignal.timeout(10_000),
          },
        );
      } catch (error) {
        // No answer, so the request may have gone through. Reads and cell updates are
        // safe to repeat; an append (POST) is not — it could add the row twice.
        if (delay === undefined || method === "POST") throw error;
        this.logger.warn("Google Sheets unreachable, retrying", {
          attempt,
          error: errorMessage(error),
        });
        await sleep(delay);
        continue;
      }

      if (response.ok) return (await response.json()) as T;

      const message = `Google Sheets ${response.status}: ${(await response.text()).slice(0, 300)}`;
      const temporary = response.status === 429 || response.status >= 500;
      if (!temporary || delay === undefined) throw new Error(message);
      this.logger.warn("Google Sheets call failed, retrying", {
        attempt,
        status: response.status,
      });
      await sleep(delay);
    }
  }
}

/** Development fallback: keeps inquiries in memory and logs them. Not for production. */
export class LogInquiryRepository implements InquiryRepository {
  readonly name = "log";
  private readonly rows: StoredInquiry[] = [];

  constructor(private readonly logger: Logger) {}

  async save(record: InquiryRecord): Promise<void> {
    this.rows.push({ rowNumber: this.rows.length + 2, record });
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
