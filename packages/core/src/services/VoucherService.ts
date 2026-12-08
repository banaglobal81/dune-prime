import { createHash, randomInt, randomUUID } from "node:crypto";

import { z } from "zod";

import type { SupportedLocale } from "../domain/inquiry";
import type { User } from "../domain/user";
import {
  addDays,
  addMonths,
  CHECKOUT_MS,
  CHECKOUT_REUSE_MS,
  CURRENCY,
  dubaiDate,
  heldAmount,
  newSerial,
  parseSerial,
  policyRefundAmount,
  POLICY_REOPEN_AFTER_MS,
  policyRefundBlocks,
  REDEMPTION_CODE_MS,
  textFor,
  usedAmount,
  voucherState,
  type Order,
  type PolicyBlock,
  type Product,
  type ProductInput,
  type Stay,
  type Voucher,
} from "../domain/voucher";
import type {
  ApprovalResult,
  Logger,
  PaymentEvent,
  PaymentGateway,
  RedemptionRecord,
  VoucherQuery,
  VoucherRepository,
} from "../ports";

type Paid = Extract<PaymentEvent, { type: "paid" }>;

interface StayInput {
  orderId: string;
  checkIn: string;
  nights: number;
  note: string;
}

/** Bound to its redemption, so equal codes do not look equal in the database. */
const codeHash = (redemptionId: string, code: string) =>
  createHash("sha256").update(`${redemptionId}:${code}`).digest("hex");

/**
 * Stay cards. A voucher exists once the payment provider says the money arrived; a browser
 * returning from the payment page proves nothing by itself.
 */
export class VoucherService {
  constructor(
    private readonly repository: VoucherRepository,
    private readonly logger: Logger,
    private readonly gateway?: PaymentGateway,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** False while no payment provider is configured. */
  get selling(): boolean {
    return Boolean(this.gateway);
  }

  async products(): Promise<Product[]> {
    return this.repository.listProducts();
  }

  /** Creates a product, or with `id` replaces it. False if there is no such product. */
  async saveProduct(input: ProductInput, id?: string): Promise<boolean> {
    const existing = id ? await this.repository.findProduct(id) : null;
    if (id && !existing) return false;
    const at = this.now().toISOString();
    await this.repository.saveProduct({
      ...input,
      id: existing?.id ?? randomUUID(),
      createdAt: existing?.createdAt ?? at,
      updatedAt: at,
    });
    return true;
  }

  /** False if there is no such product. */
  async deleteProduct(id: string): Promise<boolean> {
    return this.repository.deleteProduct(id, this.now());
  }

  /**
   * Records what is being bought and opens the payment page. "changed" when the product was
   * edited or withdrawn after the buyer saw it, "limit" at the daily limit of cards.
   */
  async checkout(
    buyer: User,
    request: { productId: string; version: string; locale: SupportedLocale },
    urls: (orderId: string) => { successUrl: string; cancelUrl: string },
  ): Promise<{ url: string } | "changed" | "closed" | "limit"> {
    if (!this.gateway) return "closed";
    const product = await this.repository.findProduct(request.productId);
    if (!product?.published || product.updatedAt !== request.version) return "changed";
    const now = this.now();
    // Going back from the payment page and buying again must not use up the daily limit.
    const since = Math.max(now.getTime() - CHECKOUT_REUSE_MS, Date.parse(product.updatedAt));
    const open = await this.repository.findOpenCheckout(
      { userId: buyer.id, productId: product.id, locale: request.locale },
      new Date(since),
    );
    if (open) return { url: open };
    const order: Order = {
      id: randomUUID(),
      userId: buyer.id,
      productId: product.id,
      texts: product.texts,
      value: product.value,
      validMonths: product.validMonths,
      locale: request.locale,
      createdAt: now.toISOString(),
      refunded: 0,
      externalAmount: 0,
    };
    if (!(await this.repository.createOrder(order))) return "limit";
    try {
      const checkout = await this.gateway.createCheckout({
        orderId: order.id,
        name: textFor(order.texts, order.locale).name,
        amount: order.value,
        currency: CURRENCY,
        email: buyer.email,
        locale: order.locale,
        expiresAt: new Date(now.getTime() + CHECKOUT_MS),
        ...urls(order.id),
      });
      await this.repository.setCheckout(order.id, checkout.id, checkout.url);
      return { url: checkout.url };
    } catch (error) {
      // Without its address nobody can pay this page, so it must not count to the limit.
      await this.repository.dropOrder(order.id);
      throw error;
    }
  }

  /**
   * A signed message from the payment provider. Returns the voucher when this call is the one
   * that issued it. Throws for a bad signature.
   */
  async receive(body: string, signature: string): Promise<Voucher | null> {
    const event = this.gateway?.readEvent(body, signature);
    if (!event) return null;
    if (event.type === "paid") return this.issue(event);
    const known =
      event.type === "refunded"
        ? await this.repository.recordRefund(event, event.total)
        : await this.repository.setDispute(event.paymentIntentId, event.open ? this.now() : null);
    if (!known) this.logger.warn("Payment event for an unknown order", { type: event.type });
    return null;
  }

  /**
   * Asks the provider about the buyer's own order, for when they are back before its message.
   * Returns the voucher when this call issued it.
   */
  async confirm(userId: string, orderId: string): Promise<Voucher | null> {
    const order = await this.repository.findVoucher(orderId);
    if (!this.gateway || order?.userId !== userId || order.paidAt || !order.checkoutId) return null;
    const payment = await this.gateway.findPayment(order.checkoutId);
    return payment?.orderId === order.id ? this.issue(payment) : null;
  }

  private async issue(payment: Paid): Promise<Voucher | null> {
    // The id comes from payment metadata, which something else on the account could also set.
    const order = z.uuid().safeParse(payment.orderId).success
      ? await this.repository.findVoucher(payment.orderId)
      : null;
    if (!order) {
      this.logger.warn("Payment for an unknown order", { orderId: payment.orderId });
      return null;
    }
    if (payment.amount !== order.value || payment.currency !== CURRENCY) {
      this.logger.error("Payment does not match its order; no voucher issued", {
        orderId: order.id,
        paid: `${payment.amount} ${payment.currency}`,
      });
      return null;
    }
    const at = this.now();
    const validUntil = addMonths(dubaiDate(at), order.validMonths);
    // A serial already in use fails the write, and the provider's retry draws another.
    const first = await this.repository.markPaid(
      order.id,
      payment.paymentIntentId,
      at,
      validUntil,
      newSerial(randomInt),
    );
    return first ? this.repository.findVoucher(order.id) : null;
  }

  async myVouchers(userId: string): Promise<Voucher[]> {
    return this.repository.listByUser(userId);
  }

  /** A guest asks for dates. The card needs a balance, and every night must be within validity. */
  async requestStay(userId: string, input: StayInput): Promise<boolean> {
    const voucher = await this.repository.findVoucher(input.orderId);
    const now = this.now();
    const today = dubaiDate(now);
    if (voucher?.userId !== userId || voucherState(voucher, today, now) !== "active") return false;
    const lastNight = addDays(input.checkIn, input.nights - 1);
    // The check-in is compared too: the end of a date far in the future does not sort as text.
    const until = voucher.validUntil!;
    if (input.checkIn < today || input.checkIn > until || lastNight > until) return false;
    return this.repository.addStay(this.stay(input, "requested", 0));
  }

  /** A guest withdraws a request that the team has not decided yet. */
  async withdrawStay(userId: string, orderId: string, stayId: string): Promise<boolean> {
    const voucher = await this.repository.findVoucher(orderId);
    if (voucher?.userId !== userId || !voucher.stays.some((s) => s.id === stayId)) return false;
    return this.repository.changeStay(stayId, ["requested"], "cancelled", this.now());
  }

  /* Partner platforms. */

  /**
   * Makes the code that will move the card's balance to `partner`. The caller emails it to the
   * buyer and, if that fails, ends it with `expireRedemption`.
   */
  async startRedemption(
    partner: string,
    typedSerial: string,
  ): Promise<
    | {
        id: string;
        code: string;
        amount: number;
        expiresAt: string;
        voucher: Voucher;
      }
    | "not_found"
    | "unavailable"
    | "too_many"
  > {
    const serial = parseSerial(typedSerial);
    const orderId = serial && (await this.repository.findOrderBySerial(serial));
    const voucher = orderId ? await this.repository.findVoucher(orderId) : null;
    if (!voucher) return "not_found";
    const now = this.now();
    const id = randomUUID();
    const code = String(randomInt(1_000_000)).padStart(6, "0");
    const expiresAt = new Date(now.getTime() + REDEMPTION_CODE_MS).toISOString();
    const started = await this.repository.startRedemption({
      id,
      orderId: voucher.id,
      partner,
      codeHash: codeHash(id, code),
      createdAt: now.toISOString(),
      expiresAt,
    });
    if (typeof started === "string") return started;
    return { id, code, amount: started.amount, expiresAt, voucher };
  }

  async expireRedemption(id: string): Promise<void> {
    return this.repository.expireRedemption(id, this.now());
  }

  /** The code the buyer received approves at once. See `VoucherRepository`. */
  async confirmRedemption(
    partner: string,
    id: string,
    code: string,
    reference: string,
  ): Promise<RedemptionRecord | Exclude<ApprovalResult, "approved">> {
    const result = await this.repository.approveRedemption(
      { id, partner, codeHash: codeHash(id, code), reference },
      this.now(),
    );
    if (result !== "approved") return result;
    return (await this.repository.findRedemption(id, partner))!;
  }

  async findRedemption(
    partner: string,
    id: string,
  ): Promise<(RedemptionRecord & { status: "pending" | "approved" | "expired" }) | null> {
    const found = await this.repository.findRedemption(id, partner);
    if (!found) return null;
    const open = found.expiresAt > this.now().toISOString();
    return { ...found, status: found.approvedAt ? "approved" : open ? "pending" : "expired" };
  }

  /* The team. */

  /**
   * Lowers or raises the record to the provider's figure, if it is still `from`. A card closed
   * for a policy refund that did not go through is opened again.
   */
  async correctRefund(order: Order, from: number, to: number): Promise<boolean> {
    const reopen = to < policyRefundAmount(order.value);
    return this.repository.correctRefund(order.id, from, to, reopen);
  }

  async hasPolicyRefund(userId: string): Promise<boolean> {
    return this.repository.hasPolicyRefund(userId);
  }

  /** Before the policy refund: closes the card. See `VoucherRepository`. */
  async claimPolicyRefund(orderId: string, requestedOn: string): Promise<boolean> {
    return this.repository.claimPolicyRefund(orderId, this.now(), requestedOn);
  }

  /** Today in Dubai. */
  today(): string {
    return dubaiDate(this.now());
  }

  /** Whether enough time has passed since the last try for no request to be on its way. */
  policyTryIsOver(order: Order): boolean {
    const last = Date.parse(order.policyRefundedAt ?? "");
    return this.now().getTime() - last >= POLICY_REOPEN_AFTER_MS;
  }

  async releasePolicyRefund(orderId: string): Promise<void> {
    return this.repository.releasePolicyRefund(orderId);
  }

  /** `refunded`: the larger of the record and the provider's figure. */
  async policyBlocks(
    voucher: Voucher,
    refunded: number,
    requestedOn: string,
  ): Promise<PolicyBlock[]> {
    const now = this.now();
    return policyRefundBlocks(
      {
        ...voucher,
        paidAt: voucher.paidAt!,
        refunded,
        used: usedAmount(voucher.stays),
        held: heldAmount(voucher, now),
        accountHadOne: await this.repository.hasPolicyRefund(voucher.userId),
      },
      requestedOn,
      now,
    );
  }

  async list(query: VoucherQuery) {
    return this.repository.listPaid(query);
  }

  async find(orderId: string): Promise<Voucher | null> {
    return this.repository.findVoucher(orderId);
  }

  async findByStay(stayId: string): Promise<Voucher | null> {
    return this.repository.findByStay(stayId);
  }

  async countRequests(): Promise<number> {
    return this.repository.countRequests();
  }

  /** The same record the provider's message makes: `total` is everything given back so far. */
  async recordRefund(order: Order, total: number): Promise<boolean> {
    const ref = { orderId: order.id, paymentIntentId: order.paymentIntentId! };
    return this.repository.recordRefund(ref, total);
  }

  /** Before a panel refund: false unless `amount` is unused. See `VoucherRepository`. */
  async holdRefund(orderId: string, refunded: number, amount: number): Promise<boolean> {
    return this.repository.holdRefund(orderId, refunded, amount, this.now());
  }

  async releaseRefundHold(orderId: string): Promise<void> {
    return this.repository.releaseRefundHold(orderId);
  }

  /** The team records a stay arranged outside the site, and deducts its amount. */
  async addStay(input: StayInput & { amount: number }): Promise<boolean> {
    return this.repository.addStay(this.stay(input, "confirmed", input.amount));
  }

  /** Confirm (deducting `amount`) or decline a request, or cancel a confirmed stay. */
  async decideStay(
    stayId: string,
    to: "confirmed" | "declined" | "cancelled",
    amount?: number,
  ): Promise<boolean> {
    const from = to === "cancelled" ? (["confirmed"] as const) : (["requested"] as const);
    return this.repository.changeStay(stayId, from, to, this.now(), amount);
  }

  private stay(input: StayInput, status: "requested" | "confirmed", amount: number): Stay {
    const at = this.now().toISOString();
    const { orderId, checkIn, nights, note } = input;
    return {
      id: randomUUID(),
      orderId,
      checkIn,
      nights,
      note,
      status,
      amount,
      createdAt: at,
      decidedAt: status === "confirmed" ? at : undefined,
    };
  }
}
