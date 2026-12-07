import "server-only";

import { ConsoleLogger } from "@dune-prime/core/adapters/logger";
import { loadConfig } from "@dune-prime/core/config";
import { VoucherService } from "@dune-prime/core/services/VoucherService";
import { createStorage } from "@dune-prime/core/storage";

import { AdminPanel } from "./panel";

async function start() {
  const config = loadConfig();
  const logger = new ConsoleLogger(config.env === "production");
  const { repository, auth, vouchers } = createStorage(config, logger);
  // No payment gateway here: money only moves on the website and in Stripe's dashboard.
  const voucherService = new VoucherService(vouchers, logger);
  try {
    await repository.init?.();
    await auth.bootstrapAdmin(config.firstAdmin);
  } catch (error) {
    await repository.close?.().catch(() => undefined);
    throw error;
  }
  return { panel: new AdminPanel(auth, repository, voucherService), storage: repository.name };
}

// Kept on globalThis so every route shares one connection pool and one set of rate limits.
const holder = globalThis as typeof globalThis & { duneAdmin?: ReturnType<typeof start> };

/** Database and services, prepared on first use. A failed start is tried again next time. */
export function runtime(): ReturnType<typeof start> {
  return (holder.duneAdmin ??= start().catch((error: unknown) => {
    // /health answers 503; the reason (a variable, the database) is only visible here.
    console.error("Server start-up failed:", error instanceof Error ? error.message : error);
    holder.duneAdmin = undefined;
    throw error;
  }));
}
