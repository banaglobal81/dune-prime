import type { InquiryPayload } from "./types";

/** Delivers an inquiry somewhere. Implementations throw on failure. */
export interface InquiryTransport {
  send(payload: InquiryPayload): Promise<void>;
}

/** Sends the inquiry as JSON to the site's inquiry route. */
export class HttpInquiryTransport implements InquiryTransport {
  constructor(
    private readonly endpoint: string,
    private readonly timeoutMs = 15_000,
  ) {}

  async send(payload: InquiryPayload): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(this.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`Inquiry endpoint responded ${response.status}`);
      }
    } finally {
      clearTimeout(timer);
    }
  }
}
