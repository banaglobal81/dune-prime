import {
  isUsable,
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
  private readonly orders = new Map<string, Order>();
  private readonly stays: Stay[] = [];

  constructor(private readonly buyer: Buyer) {}

  async listProducts() {
    return [...this.products.values()];
  }

  async findProduct(id: string) {
    return this.products.get(id) ?? null;
  }

  async saveProduct(product: Product) {
    const createdAt = this.products.get(product.id)?.createdAt ?? product.createdAt;
    this.products.set(product.id, { ...product, createdAt });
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

  async markPaid(orderId: string, paymentIntentId: string, paidAt: Date, validUntil: string) {
    const order = this.orders.get(orderId);
    if (!order || order.paidAt) return false;
    Object.assign(order, { paymentIntentId, paidAt: paidAt.toISOString(), validUntil });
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

  async listPaid({ openRequests, limit, offset }: VoucherQuery) {
    const matching = this.paid().filter(
      (o) =>
        !openRequests || this.stays.some((s) => s.orderId === o.id && s.status === "requested"),
    );
    const page = matching.slice(offset, offset + limit);
    return {
      vouchers: await Promise.all(page.map((o) => this.voucher(o))),
      total: matching.length,
    };
  }

  async addStay(stay: Stay, counted: readonly StayStatus[]) {
    if (!this.fits(stay, counted)) return false;
    this.stays.push({ ...stay });
    return true;
  }

  async changeStay(stayId: string, from: readonly StayStatus[], to: StayStatus, at: Date) {
    const stay = this.stays.find((s) => s.id === stayId);
    if (!stay || !from.includes(stay.status)) return false;
    if (to === "confirmed" && !this.fits(stay, ["confirmed"])) return false;
    Object.assign(stay, { status: to, decidedAt: at.toISOString() });
    return true;
  }

  private fits(stay: Stay, counted: readonly StayStatus[]) {
    const order = this.orders.get(stay.orderId);
    if (!order || !isUsable(order)) return false;
    const taken = this.stays
      .filter((s) => s.orderId === order.id && s.id !== stay.id && counted.includes(s.status))
      .reduce((sum, s) => sum + s.nights, 0);
    return taken + stay.nights <= order.nights;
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
      stays: this.stays.filter((s) => s.orderId === order.id).map((s) => ({ ...s })),
      buyer: { name: buyer?.name ?? "", email: buyer?.email ?? "" },
    };
  }
}
