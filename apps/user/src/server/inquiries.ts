import type { z } from "zod";

import { inquirySubmissionSchema } from "@dune-prime/core/domain/inquiry";
import type { Logger } from "@dune-prime/core/ports";
import { clientIp } from "@dune-prime/core/security/client-ip";
import { RateLimiter } from "@dune-prime/core/security/rateLimit";
import type { InquiryService } from "@dune-prime/core/services/InquiryService";

import { isJson, readLimited, reply } from "./http";

const MAX_BODY_BYTES = 32 * 1024;

interface Deps {
  inquiries: InquiryService;
  rateLimit: { max: number; windowMs: number };
  logger: Logger;
}

/**
 * POST /api/inquiries/  → 201 { ok, id }
 *                         400 { ok:false, error:"invalid", fields:[...] }
 *                         403 { ok:false, error:"spam" }
 *                         413 / 415 / 429 / 500 / 503
 * There are no CORS headers: only pages of this site can send JSON here from a browser.
 */
export function createInquiryHandler({ inquiries, rateLimit, logger }: Deps) {
  const limiter = new RateLimiter(rateLimit.max, rateLimit.windowMs);

  return async function handle(request: Request): Promise<Response> {
    try {
      const ip = clientIp(request.headers);
      const retryAfter = limiter.hit(ip ?? "unknown");
      if (retryAfter > 0) {
        return reply(429, { error: "rate_limited" }, { "Retry-After": String(retryAfter) });
      }
      if (!isJson(request)) return reply(415, { error: "unsupported_media_type" });

      const text = await readLimited(request, MAX_BODY_BYTES);
      if (text === null) return reply(413, { error: "too_large" });

      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return reply(400, { error: "invalid", fields: [] });
      }

      const parsed = inquirySubmissionSchema.safeParse(body);
      if (!parsed.success) {
        return reply(400, { error: "invalid", fields: invalidFields(parsed.error) });
      }

      const result = await inquiries.submit(parsed.data, ip);
      if (result.ok) return reply(201, { id: result.id });
      return result.reason === "spam"
        ? reply(403, { error: "spam" })
        : reply(503, { error: "unavailable" });
    } catch (error) {
      logger.error("Unhandled error", {
        error: error instanceof Error ? error.message : String(error),
        path: "/api/inquiries",
      });
      return reply(500, { error: "server_error" });
    }
  };
}

function invalidFields(error: z.ZodError): string[] {
  return [...new Set(error.issues.map((issue) => issue.path.join(".")).filter(Boolean))];
}
