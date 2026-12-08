import {
  balanceOf,
  isUsable,
  REFUND_HOLD_MS,
  usedAmount,
  type Order,
  type Product,
  type Stay,
  type StayStatus,
  type Voucher,
} from "../domain/voucher";
import type { VoucherQuery, VoucherRepository } from "../ports";

type Buyer = (userId: string) => Promise<{ name: string; email: string } | null>;

/** Vouchers in memory, for tests and local work without a database. */
export class MemoryVoucherRepository implements VoucherRepository {
  private readonly products = new Map<string, Product>();
  private readonly deleted = new Set<string>();
  private readonly orders = new Map<string, Order>();
  private readonly stays: Stay[] = [];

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
    this.orders.set(order.id, { ...order });
  }

  async setCheckout(orderId: string, checkoutId: string) {
    const order = this.orders.get(orderId);
    if (order) order.checkoutId = checkoutId;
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

  async correctRefund(orderId: string, from: number, to: number) {
    const order = this.orders.get(orderId);
    if (!order || order.refunded !== from) return false;
    order.refunded = to;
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
    if (!order?.paidAt || order.disputedAt) return false;
    if (usedAmount(this.staysOf(orderId)) + refunded + amount > order.value) return false;
    order.refundHold = amount;
    order.refundHoldUntil = new Date(at.getTime() + REFUND_HOLD_MS).toISOString();
    return true;
  }

  async releaseRefundHold(orderId: string) {
    const order = this.orders.get(orderId);
    if (order) Object.assign(order, { refundHold: undefined, refundHoldUntil: undefined });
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
      buyer: { name: buyer?.name ?? "", email: buyer?.email ?? "" },
    };
  }
}
