import { LogInquiryRepository } from "./adapters/log-repository";
import { MemoryUserRepository } from "./adapters/memory-users";
import { PostgresInquiryRepository } from "./adapters/postgres";
import { PostgresUserRepository } from "./adapters/postgres-users";
import type { AppConfig } from "./config";
import type { InquiryRepository, Logger } from "./ports";
import { AuthService } from "./services/AuthService";

/** Inquiries and accounts: PostgreSQL when configured, logging and memory otherwise. */
export function createStorage(config: AppConfig, logger: Logger) {
  const repository: InquiryRepository = config.databaseUrl
    ? new PostgresInquiryRepository(config.databaseUrl, logger)
    : new LogInquiryRepository(logger);
  const users =
    repository instanceof PostgresInquiryRepository
      ? new PostgresUserRepository(repository.pool)
      : new MemoryUserRepository();
  return { repository, auth: new AuthService(users, logger) };
}
