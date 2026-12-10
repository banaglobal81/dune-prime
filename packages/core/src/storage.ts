import { MemoryBookingRepository } from "./adapters/memory-bookings";
import { PostgresBookingRepository } from "./adapters/postgres-bookings";
import { LogInquiryRepository } from "./adapters/log-repository";
import {
  MemoryMemberInquiryRepository,
  PostgresMemberInquiryRepository,
} from "./adapters/member-inquiries";
import { MemoryPartnerRepository } from "./adapters/memory-partners";
import { PostgresPartnerRepository } from "./adapters/postgres-partners";
import { MemorySentEmailRepository, PostgresSentEmailRepository } from "./adapters/sent-emails";
import { MemoryUserRepository } from "./adapters/memory-users";
import { MemoryVoucherRepository } from "./adapters/memory-vouchers";
import { PostgresVoucherRepository } from "./adapters/postgres-vouchers";
import { PostgresInquiryRepository } from "./adapters/postgres";
import { PostgresUserRepository } from "./adapters/postgres-users";
import type { AppConfig } from "./config";
import type { InquiryRepository, Logger } from "./ports";
import { AuthService } from "./services/AuthService";

/** Inquiries, accounts, vouchers, members' inquiries and sent emails: PostgreSQL when configured, logging and memory otherwise. */
export function createStorage(config: AppConfig, logger: Logger) {
  const repository: InquiryRepository = config.databaseUrl
    ? new PostgresInquiryRepository(config.databaseUrl, logger)
    : new LogInquiryRepository(logger);
  const pool = repository instanceof PostgresInquiryRepository ? repository.pool : undefined;
  const users = pool ? new PostgresUserRepository(pool) : new MemoryUserRepository();
  const vouchers = pool
    ? new PostgresVoucherRepository(pool)
    : new MemoryVoucherRepository(async (id) => users.findById(id));
  const bookings = pool
    ? new PostgresBookingRepository(pool)
    : new MemoryBookingRepository(async (id) => users.findById(id));
  const sentEmails = pool ? new PostgresSentEmailRepository(pool) : new MemorySentEmailRepository();
  const memberInquiries = pool
    ? new PostgresMemberInquiryRepository(pool)
    : new MemoryMemberInquiryRepository(async (id) => users.findById(id));
  const partners = pool ? new PostgresPartnerRepository(pool) : new MemoryPartnerRepository();
  const auth = new AuthService(users, logger);
  return { repository, vouchers, bookings, partners, memberInquiries, sentEmails, auth };
}
