import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PostgresInquiryRepository } from "./postgres.js";
import type { InquiryRecord } from "../domain/inquiry.js";
import { silentLogger } from "../test/fakes.js";

/**
 * Runs against a real database: set TEST_DATABASE_URL to an empty, disposable one.
 * Skipped otherwise.
 */
const url = process.env.TEST_DATABASE_URL;

const record = (overrides: Partial<InquiryRecord> = {}): InquiryRecord => ({
  id: randomUUID(),
  receivedAt: "2026-11-01T10:00:00.000Z",
  name: "Sara'); DROP TABLE inquiries; --",
  email: "sara@example.com",
  type: "investor",
  phone: "+971 501234567",
  message: "안녕하세요 こんにちは",
  locale: "ja",
  consentAt: "2026-11-01T09:59:00.000Z",
  source: { page: "/ja/", referrer: "https://example.com/", utm: { source: "line" } },
  status: "New",
  owner: { name: "Investor desk" },
  ...overrides,
});

describe.skipIf(!url)("PostgresInquiryRepository", () => {
  let repository: PostgresInquiryRepository;
  let admin: pg.Client;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query("DROP TABLE IF EXISTS inquiries, schema_migrations");
    repository = new PostgresInquiryRepository(url!, silentLogger);
  });

  afterAll(async () => {
    await repository.close();
    await admin.end();
  });

  it("creates the schema once, even when started twice at the same time", async () => {
    await Promise.all([repository.init(), repository.init()]);
    await repository.init();
    const { rows } = await admin.query("SELECT version FROM schema_migrations");
    expect(rows).toEqual([{ version: 1 }]);
  });

  it("stores an inquiry and reads it back unchanged", async () => {
    const saved = record();
    await repository.save(saved);
    const [found] = await repository.findOverdue(new Date("2026-11-02T00:00:00Z"));
    expect(found?.record).toEqual(saved);
  });

  it("skips inquiries that are recent, handled or already reminded", async () => {
    await admin.query("DELETE FROM inquiries");
    const overdue = record();
    await repository.save(overdue);
    await repository.save(record({ receivedAt: "2026-11-03T00:00:00.000Z" }));
    await repository.save(record({ status: "Contacted" }));
    const cutoff = new Date("2026-11-02T00:00:00Z");

    const found = await repository.findOverdue(cutoff);
    expect(found.map((f) => f.record.id)).toEqual([overdue.id]);

    await repository.markReminded(found[0]!, new Date("2026-11-02T01:00:00Z"));
    expect(await repository.findOverdue(cutoff)).toEqual([]);
  });

  it("rejects a status outside the pipeline", async () => {
    await expect(admin.query("UPDATE inquiries SET status = 'Done'")).rejects.toThrow(/check/i);
  });
});
