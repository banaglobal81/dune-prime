import { LogInquiryRepository } from "./adapters/log-repository";
import { MemoryUserRepository } from "./adapters/memory-users";
import { MemoryVoucherRepository } from "./adapters/memory-vouchers";
import { PostgresVoucherRepository } from "./adapters/postgres-vouchers";
import { PostgresInquiryRepository } from "./adapters/postgres";
import { PostgresUserRepository } from "./adapters/postgres-users";
import type { AppConfig } from "./config";
import type { InquiryRepository, Logger } from "./ports";
import { AuthService } from "./services/AuthService";

/** Inquiries, accounts and vouchers: PostgreSQL when configured, logging and memory otherwise. */
export function createStorage(config: AppConfig, logger: Logger) {
  const repository: InquiryRepository = config.databaseUrl
    ? new PostgresInquiryRepository(config.databaseUrl, logger)
    : new LogInquiryRepository(logger);
  const pool = repository instanceof PostgresInquiryRepository ? repository.pool : undefined;
  const users = pool ? new PostgresUserRepository(pool) : new MemoryUserRepository();
  const vouchers = pool
    ? new PostgresVoucherRepository(pool)
    : new MemoryVoucherRepository(async (id) => users.findById(id));
  return { repository, vouchers, auth: new AuthService(users, logger) };
}
