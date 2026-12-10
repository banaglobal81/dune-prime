"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import formStyles from "@/components/inquiry/InquiryForm.module.css";
import styles from "@/components/vouchers/Vouchers.module.css";
import { BOOKING_API, formatMoney, type BookingList, type BookingView } from "@/lib/bookings";
import { localizedPath } from "@/lib/i18n/routes";
import type { Catalog } from "@/lib/i18n/server";
import type { LanguageCode } from "@/lib/languages";
import { fill } from "@/lib/vouchers";

/** The signed-in visitor's room bookings, shown on the account page. */
export function MyBookings({
  locale,
  copy,
  onSale,
  cancelDays,
}: {
  locale: LanguageCode;
  copy: Catalog["stay"];
  onSale: boolean;
  cancelDays: number;
}) {
  const [bookings, setBookings] = useState<BookingView[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** After returning from payment: is the booking there yet? */
  const [arrival, setArrival] = useState<"booked" | "processing" | null>(null);

  useEffect(() => {
    void (async () => {
      const id = new URLSearchParams(window.location.search).get("booking");
      if (id) {
        await fetch(BOOKING_API.confirm, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bookingId: id }),
        }).catch(() => null);
      }
      const response = await fetch(BOOKING_API.mine).catch(() => null);
      const result = response?.ok
        ? ((await response.json().catch(() => null)) as BookingList | null)
        : null;
      if (!result) {
        // Signed out: the account details send the visitor to the log-in page.
        if (response?.status !== 401) setFailed(true);
        return;
      }
      setBookings(result.bookings);
      if (!id) return;
      const booked = result.bookings.find((booking) => booking.id === id);
      // Not there yet: the address is kept, so that reloading asks about the payment again.
      if (!booked) {
        setArrival("processing");
        return;
      }
      // A booking that lost its dates says so in the list instead.
      if (booked.state === "confirmed") setArrival("booked");
      window.history.replaceState(null, "", window.location.pathname);
    })();
  }, []);

  const t = copy.mine;
  // Nothing to show to a visitor who has none while nothing is sold.
  if (!onSale && !arrival && !failed && !bookings?.length) return null;

  return (
    <section className={styles.mine} aria-labelledby="my-bookings">
      <h2 id="my-bookings" className={styles.name}>
        {t.title}
      </h2>
      {arrival ? (
        <p className={styles.note} role="status">
          {t[arrival]}
        </p>
      ) : null}
      {failed ? (
        <p className={formStyles.formError} role="alert">
          {copy.errors.failed}
        </p>
      ) : null}
      {bookings && !bookings.length ? (
        <p className={styles.note}>
          {t.none} <Link href={localizedPath(locale, "stay")}>{t.browse}</Link>
        </p>
      ) : null}
      {bookings?.length ? (
        <>
          <ul className={styles.stays}>
            {bookings.map((booking) => (
              <li key={booking.id}>
                <div>
                  <strong>{booking.roomName}</strong>
                  <span className={styles.status}>
                    {fill(t.dates, { from: booking.checkIn, to: booking.checkOut })} ·{" "}
                    {fill(t.nights, { count: booking.nights })}
                  </span>
                  <span className={styles.status}>{t.states[booking.state]}</span>
                </div>
                <div className={styles.amount}>
                  <span>
                    {fill(t.total, {
                      amount: formatMoney(locale, booking.amount, booking.currency),
                    })}
                  </span>
                  {booking.refunded ? (
                    <span className={styles.status}>
                      {fill(t.refunded, {
                        amount: formatMoney(locale, booking.refunded, booking.currency),
                      })}
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          <p className={`${styles.note} ${styles.hint}`}>
            {fill(t.cancelHint, { days: cancelDays })}
          </p>
        </>
      ) : null}
    </section>
  );
}
