import {
  policyRefundAmount,
  usedAmount,
  type PolicyBlock,
  type Voucher,
} from "@dune-prime/core/domain/voucher";
import { RefundRefusedError, type Logger, type RefundGateway } from "@dune-prime/core/ports";
import type { VoucherService } from "@dune-prime/core/services/VoucherService";

export type RefundError =
  | "no_payments"
  | "not_found"
  | "not_available"
  | "not_eligible"
  | "closed"
  | "external"
  | "too_soon"
  | "changed"
  | "too_much"
  | "provider"
  | "busy";

export interface RefundState {
  voucher: Voucher;
  /** What the payment provider says has been given back. */
  refunded: number;
  /** Deducted for confirmed stays. */
  used: number;
  /** The most that can be refunded here: the unused balance, or 0 after use at a partner. */
  left: number;
  policy: {
    /** What the policy refund gives back. */
    amount: number;
    /** The day the buyer asked, which the 14 days are counted to. */
    requestedOn: string;
    /** Empty when the policy refund can be made. */
    blocks: PolicyBlock[];
    /** The card was closed for it, but the provider shows no refund: try again. */
    retry: boolean;
    /** The card is closed but the policy amount did not go back: it can be opened again. */
    reopen: "no" | "wait" | "yes";
  };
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

  /** `requestedOn`: today unless given; a closed card keeps the date it was closed with. */
  async state(orderId: string, requestedOn?: string): Promise<RefundState | RefundError> {
    if (!this.gateway) return "no_payments";
    const voucher = await this.vouchers.find(orderId);
    if (!voucher?.paidAt || !voucher.paymentIntentId) return "not_found";
    if (voucher.disputedAt) return "not_available";
    try {
      const refunded = await this.gateway.refunded(voucher.paymentIntentId);
      const used = usedAmount(voucher.stays);
      const given = Math.max(refunded, voucher.refunded);
      const amount = policyRefundAmount(voucher.value);
      const closed = Boolean(voucher.policyRefundedAt);
      const date = voucher.policyRequestedOn ?? requestedOn ?? this.vouchers.today();
      const policy: RefundState["policy"] = {
        amount,
        requestedOn: date,
        blocks: await this.vouchers.policyBlocks(voucher, given, date),
        retry: closed && given === 0,
        reopen:
          !closed || given >= amount
            ? "no"
            : this.vouchers.policyTryIsOver(voucher)
              ? "yes"
              : "wait",
      };
      // The fee kept on a closed card is not a balance, and a card used at a partner gets no refund.
      const left =
        closed || voucher.externalAmount > 0 ? 0 : Math.max(0, voucher.value - used - refunded);
      return { voucher, refunded, used, left, policy };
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
      if (voucher.policyRefundedAt) return "closed";
      if (refunded !== expected) {
        await this.vouchers.recordRefund(voucher, refunded);
        return "changed";
      }
      // Refunds made elsewhere and not yet recorded: releasing the hold below must not free them.
      if (refunded > voucher.refunded) await this.vouchers.recordRefund(voucher, refunded);
      if (voucher.externalAmount > 0) return "external";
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
   * The policy refund: the amount comes from the card, never from the request, and the card is
   * closed before the money moves, so it cannot be spent or claimed twice meanwhile.
   */
  async policyRefund(
    orderId: string,
    requestedOn: string,
    attempt: string,
    by: string,
  ): Promise<{ recorded: boolean } | RefundError> {
    if (this.running.has(orderId)) return "busy";
    this.running.add(orderId);
    try {
      const state = await this.state(orderId, requestedOn);
      if (typeof state === "string") return state;
      const { voucher, refunded, policy } = state;
      if (refunded > 0) {
        await this.vouchers.recordRefund(voucher, refunded);
        return "not_eligible";
      }
      if (voucher.externalAmount > 0) return "external";
      if (!(await this.vouchers.claimPolicyRefund(orderId, policy.requestedOn))) {
        return "not_eligible";
      }
      // An earlier try whose outcome is unknown may still go through: then the card stays closed.
      const reopen = async () => {
        if (!policy.retry) await this.vouchers.releasePolicyRefund(orderId);
      };
      try {
        const accepted = await this.gateway!.refund({
          paymentIntentId: voucher.paymentIntentId!,
          orderId,
          amount: policy.amount,
          key: `policy-refund-${orderId}-${attempt}`,
        });
        if (!accepted) {
          await reopen();
          return "provider";
        }
      } catch (error) {
        this.report("Refund failed", orderId, error);
        if (error instanceof RefundRefusedError) await reopen();
        return "provider";
      }
      this.logger.info("Policy refund made from the panel", {
        orderId,
        amount: policy.amount,
        requestedOn: policy.requestedOn,
        by,
      });
      try {
        await this.vouchers.recordRefund(voucher, policy.amount);
        return { recorded: true };
      } catch (error) {
        this.report("Refund made but not recorded", orderId, error);
        return { recorded: false };
      }
    } finally {
      this.running.delete(orderId);
    }
  }

  /**
   * Opens a card that was closed for a policy refund the provider never made, which frees the
   * account's one refund. No money moves. Refused until the last try cannot still be on its way.
   */
  async reopen(orderId: string, by: string): Promise<true | RefundError> {
    if (this.running.has(orderId)) return "busy";
    this.running.add(orderId);
    try {
      const state = await this.state(orderId);
      if (typeof state === "string") return state;
      const { voucher, refunded, policy } = state;
      // A smaller refund made elsewhere stays off the balance of the opened card.
      if (refunded > voucher.refunded) await this.vouchers.recordRefund(voucher, refunded);
      if (policy.reopen === "no") return "changed";
      if (policy.reopen === "wait") return "too_soon";
      await this.vouchers.releasePolicyRefund(orderId);
      this.logger.info("Card reopened after a policy refund that was not made", { orderId, by });
      return true;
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
    if (!(await this.vouchers.correctRefund(voucher, recorded, refunded))) return "changed";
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
