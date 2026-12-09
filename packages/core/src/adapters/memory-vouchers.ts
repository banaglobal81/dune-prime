import {
  balanceOf,
  CHECKOUT_HOLD_MS,
  DAILY_CARD_LIMIT,
  dubaiDate,
  dubaiDayStart,
  heldAmount,
  isUsable,
  policyRefundBlocks,
  REDEMPTION_CODE_ATTEMPTS,
  REDEMPTION_STARTS_PER_DAY,
  REDEMPTION_STARTS_PER_HOUR,
  REFUND_HOLD_MS,
  usedAmount,
  type Order,
  type Product,
  type Stay,
  type StayStatus,
  type Voucher,
} from "../domain/voucher";
import type {
  ApprovalResult,
  NewRedemption,
  PartnerRedemptions,
  RedemptionRecord,
  VoucherQuery,
  VoucherRepository,
} from "../ports";

type StoredRedemption = NewRedemption & {
  amount: number;
  attempts: number;
  reference?: string;
  approvedAt?: string;
};

type Buyer = (userId: string) => Promise<{ name: string; email: string } | null>;

/** Vouchers in memory, for tests and local work without a database. */
export class MemoryVoucherRepository implements VoucherRepository {
  private readonly products = new Map<string, Product>();
  private readonly deleted = new Set<string>();
  private readonly orders = new Map<string, Order>();
  private readonly stays: Stay[] = [];
  private readonly redemptions: StoredRedemption[] = [];

  constructor(private readonly buyer: Buyer) {}

  async listProducts() {
    return [...this.products.values()].filter((p) => !this.deleted.has(p.id));
  }

  async findProduct(id: string) {
    return this.deleted.has(id) ? null : (this.products.get(id) ?? null);
  }

  async saveProduct(product: Product) {
    const createdAt = this.products.get(product.id)?.createdAt ?? product.createdAt;
    this.products.set(product.id, { ...product, createdAt });
  }

  async deleteProduct(id: string) {
    if (!(await this.findProduct(id))) return false;
    if ([...this.orders.values()].some((o) => o.productId === id)) this.deleted.add(id);
    else this.products.delete(id);
    return true;
  }

  async createOrder(order: Order) {
    const at = new Date(order.createdAt);
    const dayStart = dubaiDayStart(at).toISOString();
    const openAfter = new Date(at.getTime() - CHECKOUT_HOLD_MS).toISOString();
    const counted = [...this.orders.values()].filter(
      (o) =>
        o.userId === order.userId && (o.paidAt ? o.paidAt >= dayStart : o.createdAt > openAfter),
    );
    if (counted.length >= DAILY_CARD_LIMIT) return false;
    this.orders.set(order.id, { ...order });
    return true;
  }

  async dropOrder(orderId: string) {
    if (!this.orders.get(orderId)?.paidAt) this.orders.delete(orderId);
  }

  async setCheckout(orderId: string, checkoutId: string, url: string) {
    const order = this.orders.get(orderId);
    if (order) Object.assign(order, { checkoutId, checkoutUrl: url });
  }

  async findOpenCheckout(
    purchase: { userId: string; productId: string; locale: Order["locale"] },
    since: Date,
  ) {
    const open = [...this.orders.values()].filter(
      (o) =>
        !o.paidAt &&
        o.userId === purchase.userId &&
        o.productId === purchase.productId &&
        o.locale === purchase.locale &&
        o.createdAt >= since.toISOString(),
    );
    return open.at(-1)?.checkoutUrl ?? null;
  }

  async hasPolicyRefund(userId: string) {
    return [...this.orders.values()].some((o) => o.userId === userId && o.policyRefundedAt);
  }

  async claimPolicyRefund(orderId: string, at: Date, requestedOn: string) {
    const order = this.orders.get(orderId);
    if (!order?.paidAt || order.externalAmount > 0) return false;
    if (order.policyRefundedAt) {
      if (order.refunded !== 0 || order.disputedAt) return false;
      order.policyRefundedAt = at.toISOString();
      return true;
    }
    // No await before the write, so that two claims cannot both pass.
    const blocks = policyRefundBlocks(
      {
        ...order,
        paidAt: order.paidAt,
        used: usedAmount(this.staysOf(orderId)),
        held: heldAmount(order, at),
        accountHadOne: [...this.orders.values()].some(
          (o) => o.userId === order.userId && o.policyRefundedAt,
        ),
      },
      requestedOn,
      at,
    );
    if (blocks.length) return false;
    order.policyRefundedAt = at.toISOString();
    order.policyRequestedOn = requestedOn;
    return true;
  }

  async releasePolicyRefund(orderId: string) {
    const order = this.orders.get(orderId);
    if (order) Object.assign(order, { policyRefundedAt: undefined, policyRequestedOn: undefined });
  }

  async findVoucher(orderId: string) {
    const order = this.orders.get(orderId);
    return order ? this.voucher(order) : null;
  }

  async findByStay(stayId: string) {
    const stay = this.stays.find((s) => s.id === stayId);
    return stay ? this.findVoucher(stay.orderId) : null;
  }

  async countRequests() {
    return this.stays.filter((s) => s.status === "requested" && this.orders.get(s.orderId)?.paidAt)
      .length;
  }

  async markPaid(
    orderId: string,
    paymentIntentId: string,
    paidAt: Date,
    validUntil: string,
    serial: string,
  ) {
    const order = this.orders.get(orderId);
    if (!order || order.paidAt) return false;
    Object.assign(order, { paymentIntentId, paidAt: paidAt.toISOString(), validUntil, serial });
    return true;
  }

  async recordRefund(ref: { orderId?: string; paymentIntentId: string }, total: number) {
    const order = (ref.orderId ? this.orders.get(ref.orderId) : undefined) ?? this.byPayment(ref);
    if (!order) return false;
    order.refunded = Math.max(order.refunded, total);
    return true;
  }

  async correctRefund(orderId: string, from: number, to: number, reopen: boolean) {
    const order = this.orders.get(orderId);
    if (!order || order.refunded !== from) return false;
    order.refunded = to;
    if (reopen) await this.releasePolicyRefund(orderId);
    return true;
  }

  async setDispute(paymentIntentId: string, at: Date | null) {
    const order = this.byPayment({ paymentIntentId });
    if (!order) return false;
    order.disputedAt = at?.toISOString();
    return true;
  }

  async listByUser(userId: string) {
    return Promise.all(
      this.paid()
        .filter((o) => o.userId === userId)
        .map((o) => this.voucher(o)),
    );
  }

  async listPaid({ openRequests, serial, limit, offset }: VoucherQuery) {
    const matching = this.paid().filter(
      (o) =>
        (!serial || o.serial?.replaceAll("-", "").includes(serial)) &&
        (!openRequests || this.stays.some((s) => s.orderId === o.id && s.status === "requested")),
    );
    const page = matching.slice(offset, offset + limit);
    return {
      vouchers: await Promise.all(page.map((o) => this.voucher(o))),
      total: matching.length,
    };
  }

  async addStay(stay: Stay) {
    const left = this.left(stay.orderId, new Date(stay.createdAt));
    const enough = stay.status === "confirmed" ? stay.amount > 0 && stay.amount <= left : left > 0;
    if (!enough) return false;
    this.stays.push({ ...stay });
    return true;
  }

  async changeStay(
    stayId: string,
    from: readonly StayStatus[],
    to: StayStatus,
    at: Date,
    amount = 0,
  ) {
    const stay = this.stays.find((s) => s.id === stayId);
    if (!stay || !from.includes(stay.status)) return false;
    if (to === "confirmed") {
      if (amount <= 0 || amount > this.left(stay.orderId, at)) return false;
      stay.amount = amount;
    }
    Object.assign(stay, { status: to, decidedAt: at.toISOString() });
    return true;
  }

  async holdRefund(orderId: string, refunded: number, amount: number, at: Date) {
    const order = this.orders.get(orderId);
    if (!order?.paidAt || order.disputedAt || order.policyRefundedAt) return false;
    if (order.externalAmount > 0) return false;
    if (usedAmount(this.staysOf(orderId)) + refunded + amount > order.value) return false;
    order.refundHold = amount;
    order.refundHoldUntil = new Date(at.getTime() + REFUND_HOLD_MS).toISOString();
    return true;
  }

  async releaseRefundHold(orderId: string) {
    const order = this.orders.get(orderId);
    if (order) Object.assign(order, { refundHold: undefined, refundHoldUntil: undefined });
  }

  async findOrderBySerial(serial: string) {
    return this.paid().find((o) => o.serial === serial)?.id ?? null;
  }

  async startRedemption(redemption: NewRedemption) {
    const at = new Date(redemption.createdAt);
    const amount = this.redeemable(redemption.orderId, at);
    if (!amount) return "unavailable";
    const hourAgo = new Date(at.getTime() - 60 * 60_000).toISOString();
    const ofCard = this.redemptions.filter((r) => r.orderId === redemption.orderId);
    const dayAgo = new Date(at.getTime() - 24 * 60 * 60_000).toISOString();
    const since = (from: string) => ofCard.filter((r) => r.createdAt > from).length;
    if (
      since(hourAgo) >= REDEMPTION_STARTS_PER_HOUR ||
      since(dayAgo) >= REDEMPTION_STARTS_PER_DAY
    ) {
      return "too_many";
    }
    for (const earlier of ofCard) {
      if (!earlier.approvedAt && earlier.expiresAt > redemption.createdAt) {
        earlier.expiresAt = redemption.createdAt;
      }
    }
    this.redemptions.push({ ...redemption, amount, attempts: 0 });
    return { amount };
  }

  async expireRedemption(id: string, at: Date) {
    const found = this.redemptions.find((r) => r.id === id && !r.approvedAt);
    if (found && found.expiresAt > at.toISOString()) found.expiresAt = at.toISOString();
  }

  async approveRedemption(
    attempt: { id: string; partner: string; codeHash: string; reference: string },
    at: Date,
  ): Promise<ApprovalResult> {
    // No await in here, so that nothing else can spend the balance in between.
    const found = this.redemptions.find(
      (r) => r.id === attempt.id && r.partner === attempt.partner,
    );
    if (!found) return "not_found";
    const right = found.codeHash === attempt.codeHash;
    if (found.approvedAt) return right ? "approved" : "wrong_code";
    if (found.expiresAt <= at.toISOString()) return "expired";
    if (found.attempts >= REDEMPTION_CODE_ATTEMPTS) return "too_many";
    if (!right) {
      found.attempts += 1;
      return "wrong_code";
    }
    const amount = this.redeemable(found.orderId, at);
    if (!amount) return "unavailable";
    this.orders.get(found.orderId)!.externalAmount += amount;
    for (const stay of this.staysOf(found.orderId)) {
      if (stay.status === "requested") {
        Object.assign(stay, { status: "cancelled", decidedAt: at.toISOString() });
      }
    }
    Object.assign(found, { amount, reference: attempt.reference, approvedAt: at.toISOString() });
    return "approved";
  }

  async findRedemption(id: string, partner: string): Promise<RedemptionRecord | null> {
    const found = this.redemptions.find((r) => r.id === id && r.partner === partner);
    if (!found) return null;
    const { orderId, amount, createdAt, expiresAt, reference, approvedAt } = found;
    const serial = this.orders.get(orderId)!.serial!;
    return {
      id,
      orderId,
      serial,
      partner,
      amount,
      createdAt,
      expiresAt,
      reference,
      approvedAt,
    };
  }

  async approvedRedemptionsOf(partner: string, limit: number): Promise<PartnerRedemptions> {
    const approved = this.redemptions
      .filter((r) => r.partner === partner && r.approvedAt)
      .sort((a, b) => b.approvedAt!.localeCompare(a.approvedAt!));
    return {
      redemptions: approved.slice(0, limit).map((r) => ({
        id: r.id,
        serial: this.orders.get(r.orderId)!.serial!,
        amount: r.amount,
        reference: r.reference!,
        approvedAt: r.approvedAt!,
      })),
      count: approved.length,
      total: approved.reduce((sum, r) => sum + r.amount, 0),
    };
  }

  /** What a partner could take at `at`: the balance of a card still valid. */
  private redeemable(orderId: string, at: Date) {
    const order = this.orders.get(orderId);
    // A card is not both refunded and used outside: wait for a refund in progress.
    if (!order?.validUntil || dubaiDate(at) > order.validUntil || heldAmount(order, at)) return 0;
    return this.left(orderId, at);
  }

  /** What can be spent at `at`; nothing on a card that cannot be used. */
  private left(orderId: string, at: Date) {
    const order = this.orders.get(orderId);
    if (!order || !isUsable(order)) return 0;
    return balanceOf({ ...order, stays: this.staysOf(orderId) }, at);
  }

  private staysOf(orderId: string) {
    return this.stays.filter((s) => s.orderId === orderId);
  }

  private byPayment({ paymentIntentId }: { paymentIntentId: string }) {
    return [...this.orders.values()].find((o) => o.paymentIntentId === paymentIntentId);
  }

  private paid() {
    return [...this.orders.values()]
      .filter((o) => o.paidAt)
      .sort((a, b) => b.paidAt!.localeCompare(a.paidAt!));
  }

  private async voucher(order: Order): Promise<Voucher> {
    const buyer = await this.buyer(order.userId);
    return {
      ...order,
      stays: this.staysOf(order.id).map((s) => ({ ...s })),
      redemptions: this.redemptions
        .filter((r) => r.orderId === order.id && r.approvedAt)
        .map(({ id, partner, reference, amount, approvedAt }) => ({
          id,
          partner,
          reference: reference!,
          amount,
          approvedAt: approvedAt!,
        }))
        .sort((a, b) => a.approvedAt.localeCompare(b.approvedAt)),
      buyer: { name: buyer?.name ?? "", email: buyer?.email ?? "" },
    };
  }
}
