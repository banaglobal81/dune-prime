import { usedAmount, type Voucher } from "@dune-prime/core/domain/voucher";
import { RefundRefusedError, type Logger, type RefundGateway } from "@dune-prime/core/ports";
import type { VoucherService } from "@dune-prime/core/services/VoucherService";

export type RefundError =
  "no_payments" | "not_found" | "not_available" | "changed" | "too_much" | "provider" | "busy";

export interface RefundState {
  voucher: Voucher;
  /** What the payment provider says has been given back. */
  refunded: number;
  /** Deducted for confirmed stays. */
  used: number;
  /** The unused balance: the most that can be refunded here. */
  left: number;
}

/**
 * Refunds from the panel. The provider is asked what has already gone back before any money
 * moves, and the request must have been made against that same figure, so a repeated or
 * outdated form refunds nothing.
 */
export class Refunds {
  private readonly running = new Set<string>();

  constructor(
    private readonly vouchers: VoucherService,
    private readonly logger: Logger,
    /** Left out while the panel has no refund key. */
    private readonly gateway?: RefundGateway,
  ) {}

  get ready(): boolean {
    return Boolean(this.gateway);
  }

  async state(orderId: string): Promise<RefundState | RefundError> {
    if (!this.gateway) return "no_payments";
    const voucher = await this.vouchers.find(orderId);
    if (!voucher?.paidAt || !voucher.paymentIntentId) return "not_found";
    if (voucher.disputedAt) return "not_available";
    try {
      const refunded = await this.gateway.refunded(voucher.paymentIntentId);
      const used = usedAmount(voucher.stays);
      return { voucher, refunded, used, left: Math.max(0, voucher.value - used - refunded) };
    } catch (error) {
      this.report("Could not read refunds", orderId, error);
      return "provider";
    }
  }

  /**
   * `expected`: what had been refunded when the teammate confirmed. `attempt`: one per loaded
   * confirmation form, so that form refunds once while a fresh one can try again after the
   * provider's saved refusal.
   */
  async refund(
    orderId: string,
    amount: number,
    expected: number,
    attempt: string,
    by: string,
  ): Promise<{ recorded: boolean } | RefundError> {
    if (this.running.has(orderId)) return "busy";
    this.running.add(orderId);
    try {
      const state = await this.state(orderId);
      if (typeof state === "string") return state;
      const { voucher, refunded, left } = state;
      if (refunded !== expected) {
        await this.vouchers.recordRefund(voucher, refunded);
        return "changed";
      }
      // Refunds made elsewhere and not yet recorded: releasing the hold below must not free them.
      if (refunded > voucher.refunded) await this.vouchers.recordRefund(voucher, refunded);
      // Takes the amount out of the balance first, so a stay confirmed meanwhile cannot spend it.
      if (amount > left || !(await this.vouchers.holdRefund(orderId, refunded, amount))) {
        return "too_much";
      }
      try {
        const accepted = await this.gateway!.refund({
          paymentIntentId: voucher.paymentIntentId!,
          orderId,
          amount,
          key: `panel-refund-${orderId}-${attempt}`,
        });
        if (!accepted) {
          await this.vouchers.releaseRefundHold(orderId);
          return "provider";
        }
      } catch (error) {
        this.report("Refund failed", orderId, error);
        // Without a clear refusal the money may have moved, so the hold is left to run out.
        if (error instanceof RefundRefusedError) await this.vouchers.releaseRefundHold(orderId);
        return "provider";
      }
      this.logger.info("Refund made from the panel", { orderId, amount, by });
      try {
        await this.vouchers.recordRefund(voucher, refunded + amount);
        await this.vouchers.releaseRefundHold(orderId);
        return { recorded: true };
      } catch (error) {
        // The money has moved; the provider's webhook records it too.
        this.report("Refund made but not recorded", orderId, error);
        return { recorded: false };
      }
    } finally {
      this.running.delete(orderId);
    }
  }

  /**
   * Sets the record to the provider's figure when it is lower, as after a refund that failed.
   * No money moves. `expected` and `recorded` are the two figures the teammate confirmed.
   */
  async correct(
    orderId: string,
    expected: number,
    recorded: number,
    by: string,
  ): Promise<true | RefundError> {
    const state = await this.state(orderId);
    if (typeof state === "string") return state;
    const { voucher, refunded } = state;
    if (refunded !== expected || voucher.refunded !== recorded || refunded >= recorded) {
      return "changed";
    }
    if (!(await this.vouchers.correctRefund(orderId, recorded, refunded))) return "changed";
    this.logger.info("Refund record corrected from the panel", {
      orderId,
      from: recorded,
      to: refunded,
      by,
    });
    return true;
  }

  private report(message: string, orderId: string, error: unknown) {
    this.logger.error(message, {
      orderId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
