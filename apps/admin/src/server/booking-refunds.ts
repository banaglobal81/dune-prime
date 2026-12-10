import type { GuestBooking } from "@dune-prime/core/domain/booking";
import { RefundRefusedError, type Logger, type RefundGateway } from "@dune-prime/core/ports";
import type { BookingService } from "@dune-prime/core/services/BookingService";

import type { RefundError } from "./refunds";

export type BookingRefundError =
  | Extract<
      RefundError,
      "no_payments" | "not_found" | "not_available" | "changed" | "too_much" | "provider" | "busy"
    >
  /** The provider said no, so no money moved. */
  | "refused";

export interface BookingRefundState {
  booking: GuestBooking;
  /** Given back so far: the larger of the provider's figure and our record. */
  refunded: number;
  /** What the provider says, which is lower than the record after a refund that failed. */
  provider: number;
  /** The most that can still be refunded. */
  left: number;
}

/**
 * Refunds of room bookings from the panel, with the same safety as card refunds: the provider is
 * asked what has already gone back, and the request must have been made against that same figure.
 */
export class BookingRefunds {
  private readonly running = new Set<string>();

  constructor(
    private readonly bookings: BookingService,
    private readonly logger: Logger,
    /** Left out while the panel has no refund key. */
    private readonly gateway?: RefundGateway,
  ) {}

  async state(id: string): Promise<BookingRefundState | BookingRefundError> {
    if (!this.gateway) return "no_payments";
    const booking = await this.bookings.find(id);
    if (!booking?.paidAt || !booking.paymentIntentId) return "not_found";
    if (booking.disputedAt) return "not_available";
    try {
      const provider = await this.gateway.refunded(booking.paymentIntentId);
      const refunded = Math.max(provider, booking.refunded);
      return { booking, provider, refunded, left: Math.max(0, booking.amount - refunded) };
    } catch (error) {
      this.report("Could not read refunds", id, error);
      return "provider";
    }
  }

  /** `expected` and `attempt` come from the one confirmation form that was submitted. */
  async refund(
    id: string,
    amount: number,
    expected: number,
    attempt: string,
    by: string,
  ): Promise<{ recorded: boolean } | BookingRefundError> {
    if (this.running.has(id)) return "busy";
    this.running.add(id);
    try {
      const state = await this.state(id);
      if (typeof state === "string") return state;
      const { booking, refunded, left } = state;
      // Refunds made elsewhere and not yet recorded.
      if (refunded > booking.refunded) await this.bookings.recordRefund(booking, refunded);
      if (refunded !== expected) return "changed";
      if (amount > left) return "too_much";
      try {
        const accepted = await this.gateway!.refund({
          paymentIntentId: booking.paymentIntentId!,
          orderId: id,
          amount,
          key: `panel-booking-refund-${id}-${attempt}`,
        });
        if (!accepted) return "refused";
      } catch (error) {
        this.report("Refund failed", id, error);
        // Without a clear refusal the money may have moved.
        return error instanceof RefundRefusedError ? "refused" : "provider";
      }
      this.logger.info("Booking refund made from the panel", { bookingId: id, amount, by });
      try {
        await this.bookings.recordRefund(booking, refunded + amount);
        return { recorded: true };
      } catch (error) {
        // The money has moved; the provider's webhook records it too.
        this.report("Refund made but not recorded", id, error);
        return { recorded: false };
      }
    } finally {
      this.running.delete(id);
    }
  }

  private report(message: string, bookingId: string, error: unknown) {
    this.logger.error(message, {
      bookingId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
