import Stripe from "stripe";

import {
  BadSignatureError,
  type PaymentEvent,
  type PaymentGateway,
  type RefundGateway,
  RefundRefusedError,
} from "../ports";

type Paid = Extract<PaymentEvent, { type: "paid" }>;

/**
 * Answers that say the request was not carried out. A lost connection, a server error or a clash
 * over the idempotency key say nothing about the money.
 */
const isRefusal = (error: unknown): error is Error =>
  error instanceof Stripe.errors.StripeInvalidRequestError ||
  error instanceof Stripe.errors.StripeCardError ||
  error instanceof Stripe.errors.StripeAuthenticationError ||
  error instanceof Stripe.errors.StripePermissionError ||
  error instanceof Stripe.errors.StripeRateLimitError;

const kindOf = (metadata: Stripe.Metadata | null | undefined) =>
  metadata?.kind === "booking" ? { kind: "booking" as const } : {};

const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : value?.id;

/** The payment of a paid checkout of ours, otherwise null. */
function paid(session: Stripe.Checkout.Session): Paid | null {
  const orderId = session.metadata?.order_id;
  const paymentIntentId = idOf(session.payment_intent);
  if (session.payment_status !== "paid" || !orderId || !paymentIntentId) return null;
  return {
    type: "paid",
    ...kindOf(session.metadata),
    orderId,
    paymentIntentId,
    amount: session.amount_total ?? 0,
    currency: session.currency ?? "",
  };
}

/**
 * Stripe Checkout (https://docs.stripe.com/api/checkout/sessions): the card is typed on
 * Stripe's page, never on ours.
 */
export class StripeGateway implements PaymentGateway {
  private readonly stripe: Stripe;

  constructor(private readonly keys: { secretKey: string; webhookSecret: string }) {
    this.stripe = new Stripe(keys.secretKey);
  }

  async createCheckout(input: Parameters<PaymentGateway["createCheckout"]>[0]) {
    const metadata = { order_id: input.orderId, ...(input.kind && { kind: input.kind }) };
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: "payment",
        allowed_payment_method_types: ["card"],
        // The guest has chosen dirhams or dollars: no local currency with a conversion fee on top.
        ...(input.kind === "booking" && { adaptive_pricing: { enabled: false } }),
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: input.currency,
              unit_amount: input.amount,
              product_data: { name: input.name },
            },
          },
        ],
        customer_email: input.email,
        client_reference_id: input.orderId,
        metadata,
        // Copied to the charge, so a refund can be matched to its order.
        payment_intent_data: { metadata },
        locale: input.locale,
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        expires_at: Math.floor(input.expiresAt.getTime() / 1000),
      },
      { idempotencyKey: input.orderId },
    );
    if (!session.url) throw new Error("Stripe returned no payment page");
    return { id: session.id, url: session.url };
  }

  async expireCheckout(checkoutId: string): Promise<void> {
    await this.stripe.checkout.sessions.expire(checkoutId);
  }

  async findPayment(checkoutId: string): Promise<Paid | null> {
    return paid(await this.stripe.checkout.sessions.retrieve(checkoutId));
  }

  readEvent(body: string, signature: string): PaymentEvent | null {
    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(body, signature, this.keys.webhookSecret);
    } catch {
      throw new BadSignatureError("Webhook signature check failed");
    }
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        return paid(event.data.object);
      case "charge.refunded": {
        const charge = event.data.object;
        const paymentIntentId = idOf(charge.payment_intent);
        if (!paymentIntentId) return null;
        return {
          type: "refunded",
          ...kindOf(charge.metadata),
          orderId: charge.metadata?.order_id,
          paymentIntentId,
          total: charge.amount_refunded,
        };
      }
      case "charge.dispute.created":
      case "charge.dispute.closed": {
        const dispute = event.data.object;
        const paymentIntentId = idOf(dispute.payment_intent);
        if (!paymentIntentId) return null;
        const open = dispute.status !== "won" && dispute.status !== "warning_closed";
        return { type: "disputed", paymentIntentId, open };
      }
      default:
        return null;
    }
  }
}

/**
 * Refunds (https://docs.stripe.com/api/refunds). Kept apart from the gateway above so the team
 * panel needs only a key that can make refunds.
 */
export class StripeRefunds implements RefundGateway {
  constructor(
    secretKey: string,
    private readonly stripe: Stripe = new Stripe(secretKey),
  ) {}

  async refunded(paymentIntentId: string) {
    const list = await this.stripe.refunds.list({ payment_intent: paymentIntentId, limit: 100 });
    if (list.has_more) throw new Error("Too many refunds on one payment");
    return list.data
      .filter((r) => r.status !== "failed" && r.status !== "canceled")
      .reduce((sum, r) => sum + r.amount, 0);
  }

  async refund(input: Parameters<RefundGateway["refund"]>[0]) {
    const refund = await this.stripe.refunds
      .create(
        {
          payment_intent: input.paymentIntentId,
          amount: input.amount,
          metadata: { order_id: input.orderId },
        },
        { idempotencyKey: input.key },
      )
      .catch((error: unknown) => {
        throw isRefusal(error) ? new RefundRefusedError(error.message) : error;
      });
    return refund.status !== "failed" && refund.status !== "canceled";
  }
}
