import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { cancelBooking } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { shortAed, when } from "@/lib/format";
import { strings } from "@/lib/strings";
import { LOGIN_PATH, requireAdmin } from "@/server/session";
import { money, bookingState, ROOM_NAMES } from "@dune-prime/core/domain/booking";

import { BookingState } from "../state";

const t = strings.bookings;

/** One paid booking: what it is, and cancelling it. */
export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const { panel, token } = await requireAdmin();
  const data = await panel.getBooking(token, id);
  if (!data.ok) {
    if (data.error === "unauthorized") redirect(LOGIN_PATH);
    notFound();
  }

  const { booking, canEmail } = data;
  const state = bookingState(booking);
  const conflict = Boolean(booking.conflictAt);
  const done = (["cancelled", "sent", "unsent"] as const).find((d) => d === query.done);

  return (
    <>
      <p>
        <Link href="/bookings">{t.back}</Link>
      </p>
      <h1>
        {booking.guest.name} <BookingState booking={booking} />
      </h1>
      {done ? (
        <p role="status" className={done === "unsent" ? "error" : "done"}>
          {t.done[done]}
        </p>
      ) : null}
      {state === "conflict" && booking.refunded < booking.amount ? (
        <p className="error">{t.conflictNote}</p>
      ) : null}
      <article className="card stack">
        <p>
          <a href={`mailto:${encodeURIComponent(booking.guest.email)}`}>{booking.guest.email}</a>
        </p>
        <p>{ROOM_NAMES[booking.roomId]}</p>
        <p>
          <strong>{t.stay(booking.checkIn, booking.checkOut, booking.nightly.length)}</strong>
        </p>
        <p>
          {t.amount} {money(booking.amount, booking.currency)}
          {booking.refunded ? ` · ${t.refunded} ${money(booking.refunded, booking.currency)}` : ""}
        </p>
        {booking.note ? (
          <p className="message">
            {t.note}: {booking.note}
          </p>
        ) : null}
        <details>
          <summary>{t.nightly}</summary>
          <ul>
            {booking.nightly.map(({ night, price }) => (
              <li key={night}>
                {night} · {shortAed(price)}
              </li>
            ))}
          </ul>
        </details>
        <p className="muted">
          {t.paid} {when.format(new Date(booking.paidAt!))}
          {booking.cancelledAt
            ? ` · ${t.cancelledAt} ${when.format(new Date(booking.cancelledAt))}`
            : ""}
          {" · "}
          <a
            href={`https://dashboard.stripe.com/payments/${booking.paymentIntentId}`}
            target="_blank"
            rel="noreferrer"
          >
            {t.payment}
          </a>
        </p>
      </article>

      {booking.cancelledAt ? null : (
        <article className="card stack">
          <h2>{t.cancel.title}</h2>
          <p className="muted">{t.cancel.hint}</p>
          {conflict && booking.refunded < booking.amount ? (
            <p className="error">{t.cancel.unrefunded}</p>
          ) : null}
          {canEmail ? null : <p className="error">{strings.email.notConfigured}</p>}
          <ActionForm action={cancelBooking} className="stack narrow" keepInput>
            <input type="hidden" name="id" value={booking.id} />
            <label>
              {t.cancel.message}
              <textarea name="message" rows={3} maxLength={1000} />
            </label>
            <label className="check">
              <input name="notify" type="checkbox" defaultChecked />
              {t.cancel.notify}
            </label>
            <label className="check">
              <input name="confirmed" type="checkbox" required />
              {t.cancel.confirm}
            </label>
            <button type="submit">{t.cancel.submit}</button>
          </ActionForm>
        </article>
      )}

      <p>
        <Link href={`/bookings/${booking.id}/refund`} prefetch={false}>
          {t.refund.open}
        </Link>
      </p>
    </>
  );
}
