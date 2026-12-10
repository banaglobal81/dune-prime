import { describe, expect, it } from "vitest";

import { MemoryBookingRepository } from "../src/adapters/memory-bookings";
import { bookingRequestSchema, nightlyPrice, type BookingRequest } from "../src/domain/booking";
import type { User } from "../src/domain/user";
import type { PaymentEvent, PaymentGateway } from "../src/ports";
import { BookingService } from "../src/services/BookingService";

const logger = { info: () => {}, warn: () => {}, error: () => {} };
const guest = (id: string) => ({ id, email: `${id}@example.com` }) as User;
const urls = () => ({ successUrl: "https://s", cancelUrl: "https://c" });

function setup() {
  let now = new Date("2027-01-01T08:00:00Z");
  const expired: string[] = [];
  const pages: string[] = [];
  const gateway: PaymentGateway = {
    async createCheckout({ orderId }) {
      pages.push(orderId);
      return { id: `cs_${orderId}`, url: `https://pay/${orderId}` };
    },
    async expireCheckout(id) {
      expired.push(id);
    },
    async findPayment() {
      return null;
    },
    readEvent: (body) => JSON.parse(body) as PaymentEvent,
  };
  const repository = new MemoryBookingRepository(async (id) => ({
    name: id,
    email: `${id}@example.com`,
  }));
  const service = new BookingService(repository, logger, gateway, () => now);
  const later = (minutes: number) => (now = new Date(now.getTime() + minutes * 60_000));
  const request = (changes: Partial<BookingRequest> = {}) =>
    bookingRequestSchema.parse({
      roomId: "elite-706",
      checkIn: "2027-01-10",
      checkOut: "2027-01-12",
      amount: 20_000,
      agreed: true,
      locale: "en",
      ...changes,
    });
  const pay = (orderId: string, amount = 20_000, currency = "aed") =>
    service.receive(
      JSON.stringify({
        type: "paid",
        kind: "booking",
        orderId,
        paymentIntentId: `pi_${orderId}`,
        amount,
        currency,
      }),
      "signed",
    );
  // AED 36,500 a year at 1.00 times: AED 100 a night.
  const price = () =>
    service.saveRoom({ id: "elite-706", annualRent: 3_650_000, multiplier: 100, open: true });
  const nights = async (userId?: string) =>
    (await service.availability(userId)).rooms.find((r) => r.id === "elite-706")!.nights;
  return { service, request, pay, price, nights, later, expired, pages };
}

describe("room bookings", () => {
  it("prices a night from the yearly figure and the multiplier, in whole dirhams", () => {
    expect(nightlyPrice({ annualRent: 4_800_000, multiplier: 230 })).toBe(30_200);
    expect(nightlyPrice({ annualRent: 4_800_000, multiplier: 245 })).toBe(32_200);
    expect(nightlyPrice({ annualRent: 4_800_000, multiplier: 260 })).toBe(34_200);
    expect(nightlyPrice({ annualRent: null, multiplier: 245 })).toBeNull();
  });

  it("cannot be made until the room has a price", async () => {
    const { service, request, nights } = setup();
    expect((await nights())["2027-01-10"]).toBeNull();
    expect(await service.checkout(guest("a"), request(), urls)).toBe("taken");
  });

  it("charges each night's price and refuses a total the guest did not see", async () => {
    const { service, request, price, nights } = setup();
    await price();
    await service.setDates({
      roomId: "elite-706",
      from: "2027-01-11",
      to: "2027-01-11",
      action: "price",
      price: 15_000,
    });
    expect((await nights())["2027-01-11"]).toBe(15_000);
    expect(await service.checkout(guest("a"), request(), urls)).toBe("changed");
    expect(await service.checkout(guest("a"), request({ amount: 25_000 }), urls)).toHaveProperty(
      "url",
    );
  });

  it("charges the same total in US dollars when the guest chooses them", async () => {
    const { service, request, price, pay, pages } = setup();
    await price();
    await service.checkout(guest("a"), request({ currency: "usd" }), urls);
    // AED 200.00 at 3.6725 is USD 54.46; the dirham figure or currency does not pay it.
    expect((await pay(pages[0]!, 20_000, "aed")).paid).toBeNull();
    expect((await pay(pages[0]!, 5_446, "aed")).paid).toBeNull();
    expect((await pay(pages[0]!, 5_446, "usd")).paid).toMatchObject({
      amount: 5_446,
      currency: "usd",
    });
  });

  it("keeps the dates while one guest pays, but not from that guest", async () => {
    const { service, request, price, nights, expired, pages } = setup();
    await price();
    await service.checkout(guest("a"), request(), urls);
    expect(await service.checkout(guest("b"), request(), urls)).toBe("taken");
    expect((await nights("b"))["2027-01-10"]).toBeNull();
    expect((await nights("a"))["2027-01-10"]).toBe(10_000);

    expect(await service.checkout(guest("a"), request(), urls)).toHaveProperty("url");
    expect(expired).toEqual([`cs_${pages[0]}`]);
  });

  it("frees unpaid dates after the payment page expires", async () => {
    const { service, request, price, later } = setup();
    await price();
    await service.checkout(guest("a"), request(), urls);
    later(37);
    expect(await service.checkout(guest("b"), request(), urls)).toHaveProperty("url");
  });

  it("confirms once on payment; check-out day stays free for the next guest", async () => {
    const { service, request, price, pay, pages } = setup();
    await price();
    await service.checkout(guest("a"), request(), urls);
    expect((await pay(pages[0]!, 1)).paid).toBeNull();
    expect((await pay(pages[0]!)).paid).toMatchObject({ amount: 20_000 });
    expect(await pay(pages[0]!)).toEqual({ handled: true, paid: null });
    const next = request({ checkIn: "2027-01-12", checkOut: "2027-01-14" });
    expect(await service.checkout(guest("b"), next, urls)).toHaveProperty("url");
  });

  it("marks a late payment as a conflict when the dates have gone", async () => {
    const { service, request, price, pay, later, pages } = setup();
    await price();
    await service.checkout(guest("a"), request(), urls);
    later(37);
    await service.checkout(guest("b"), request(), urls);
    await pay(pages[1]!);
    expect((await pay(pages[0]!)).paid?.conflictAt).toBeDefined();
    expect(await service.countConflicts()).toBe(1);
  });

  it("refuses to block booked nights and frees them on cancellation", async () => {
    const { service, request, price, pay, nights, pages } = setup();
    await price();
    await service.checkout(guest("a"), request(), urls);
    await pay(pages[0]!);
    const block = {
      roomId: "elite-706",
      from: "2027-01-11",
      to: "2027-01-13",
      action: "block",
      price: null,
    } as const;
    expect(await service.setDates(block)).toBe(false);
    expect(await service.cancel(pages[0]!)).toBe(true);
    expect((await nights())["2027-01-11"]).toBe(10_000);
    expect(await service.setDates(block)).toBe(true);
    expect((await nights())["2027-01-11"]).toBeNull();
  });

  it("keeps a block when a special price is set over it", async () => {
    const { service, price, nights } = setup();
    await price();
    const range = { roomId: "elite-706", from: "2027-01-10", to: "2027-01-10" } as const;
    await service.setDates({ ...range, action: "block", price: null });
    await service.setDates({ ...range, action: "price", price: 15_000 });
    expect((await nights())["2027-01-10"]).toBeNull();
    await service.setDates({ ...range, action: "open", price: null });
    expect((await nights())["2027-01-10"]).toBe(10_000);
  });

  it("confirms a late payment when the other guest has not paid", async () => {
    const { service, request, price, pay, later, pages } = setup();
    await price();
    await service.checkout(guest("a"), request(), urls);
    later(37);
    await service.checkout(guest("b"), request(), urls);
    expect((await pay(pages[0]!)).paid?.conflictAt).toBeUndefined();
    expect((await pay(pages[1]!)).paid?.conflictAt).toBeDefined();
  });

  it("refuses today, more than 30 nights and an empty stay", async () => {
    const { service, request, price } = setup();
    await price();
    for (const dates of [
      { checkIn: "2027-01-01", checkOut: "2027-01-03" },
      { checkIn: "2027-01-10", checkOut: "2027-02-10" },
      { checkIn: "2027-01-10", checkOut: "2027-01-10" },
    ]) {
      expect(await service.checkout(guest("a"), request(dates), urls)).toBe("invalid");
    }
  });

  it("leaves messages about stay cards alone", async () => {
    const { service } = setup();
    const paid = { type: "paid", orderId: "x", paymentIntentId: "p", amount: 1, currency: "usd" };
    expect((await service.receive(JSON.stringify(paid), "signed")).handled).toBe(false);
    const refunded = { type: "refunded", paymentIntentId: "p", total: 1 };
    expect((await service.receive(JSON.stringify(refunded), "signed")).handled).toBe(false);
  });
});
