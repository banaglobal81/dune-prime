import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { refundBooking } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { strings } from "@/lib/strings";
import type { BookingRefundState } from "@/server/booking-refunds";
import { LOGIN_PATH, requireAdmin } from "@/server/session";
import { bookingState, FREE_CANCEL_DAYS, money, ROOM_NAMES } from "@dune-prime/core/domain/booking";
import { addDays, dubaiDate, moneySchema } from "@dune-prime/core/domain/voucher";

import { BookingState } from "../../state";

const t = strings.bookings;

function RefundSteps({
  state: { booking, refunded, provider, left },
  attempt,
  full,
  typed,
  requested,
}: {
  state: BookingRefundState;
  attempt: string;
  /** The policy gives everything back, so that amount is filled in. */
  full: boolean;
  typed?: string;
  requested?: string;
}) {
  const parsed = moneySchema.safeParse(typed);
  const amount = parsed.success && parsed.data <= left ? parsed.data : null;
  const show = (value: number) => money(value, booking.currency);
  return (
    <>
      <p>
        {t.refund.paid} {show(booking.amount)} · {t.refund.refunded} {show(refunded)} ·{" "}
        <strong>
          {t.refund.left} {show(left)}
        </strong>
      </p>
      {booking.refunded > provider ? (
        <p className="error">{t.refund.mismatch(show(booking.refunded), show(provider))}</p>
      ) : null}
      {left === 0 ? (
        <p>{t.refund.nothingLeft}</p>
      ) : amount === null ? (
        <form method="get" className="stack narrow">
          {typed === undefined ? null : <p className="error">{t.refund.badAmount}</p>}
          {requested ? <input type="hidden" name="requested" value={requested} /> : null}
          <label>
            {t.refund.amount(booking.currency.toUpperCase())}
            <input
              name="amount"
              inputMode="decimal"
              pattern="\d{1,7}(\.\d{1,2})?"
              defaultValue={full ? (left / 100).toFixed(2) : ""}
              key={String(full)}
              required
            />
          </label>
          <button type="submit">{t.refund.next}</button>
        </form>
      ) : (
        <>
          <h3>{t.refund.confirmTitle(show(amount), booking.guest.name)}</h3>
          {bookingState(booking) === "confirmed" ? (
            <p className="error">{t.refund.stillBooked}</p>
          ) : null}
          <p className="muted">{t.refund.noEmail}</p>
          <ActionForm action={refundBooking} className="stack narrow">
            <input type="hidden" name="id" value={booking.id} />
            <input type="hidden" name="amount" value={(amount / 100).toFixed(2)} />
            <input type="hidden" name="expected" value={refunded} />
            <input type="hidden" name="attempt" value={attempt} />
            <label className="check">
              <input name="confirmed" type="checkbox" required />
              {t.refund.irreversible}
            </label>
            <button type="submit">{t.refund.execute(show(amount))}</button>
          </ActionForm>
          <p>
            <Link href={`/bookings/${booking.id}/refund`}>{t.refund.again}</Link>
          </p>
        </>
      )}
    </>
  );
}

/**
 * Its address contains "/refund", where the agents' browser script sends nothing. Two steps: the
 * amount (kept in the address), then an explicit confirmation.
 */
export default async function BookingRefundPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ amount?: string; done?: string; requested?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const { panel, token } = await requireAdmin();
  const data = await panel.getBooking(token, id);
  if (!data.ok) {
    if (data.error === "unauthorized") redirect(LOGIN_PATH);
    notFound();
  }

  const { booking, today, refund, attempt } = data;
  const conflict = Boolean(booking.conflictAt);
  const paidOn = dubaiDate(new Date(booking.paidAt!));
  const asked =
    query.requested && /^\d{4}-\d{2}-\d{2}$/.test(query.requested) && query.requested <= today
      ? query.requested
      : today;
  const full = conflict || asked <= addDays(booking.checkIn, -FREE_CANCEL_DAYS);
  const done = (["refunded", "late"] as const).find((d) => d === query.done);

  return (
    <>
      <p>
        <Link href={`/bookings/${booking.id}`}>{t.refund.back}</Link>
      </p>
      <h1>
        {t.refund.title} <BookingState booking={booking} />
      </h1>
      {done ? (
        <p role="status" className="done">
          {t.done[done]}
        </p>
      ) : null}
      <p>
        {booking.guest.name} · {booking.guest.email}
      </p>
      <p>
        {ROOM_NAMES[booking.roomId]}
        <br />
        {t.stay(booking.checkIn, booking.checkOut, booking.nightly.length)}
      </p>
      <article className="card stack">
        <h2>{t.policy.title}</h2>
        <p className="muted">{t.policy.rule(FREE_CANCEL_DAYS)}</p>
        {conflict ? (
          <p>
            <strong>{t.policy.conflict}</strong>
          </p>
        ) : (
          <>
            <form method="get" className="filters">
              <label>
                {t.policy.requestedOn}
                <input
                  name="requested"
                  type="date"
                  min={paidOn}
                  max={today}
                  defaultValue={asked}
                  required
                />
              </label>
              <button type="submit" className="quiet">
                {t.policy.check}
              </button>
            </form>
            <p>
              <strong>
                {asked}: {full ? t.policy.full : t.policy.none}
              </strong>
            </p>
          </>
        )}
      </article>

      <article className="card stack">
        <h2>{t.refund.execution}</h2>
        <p>
          <a
            href={`https://dashboard.stripe.com/payments/${booking.paymentIntentId}`}
            target="_blank"
            rel="noreferrer"
          >
            {t.payment}
          </a>
        </p>
        {typeof refund === "string" ? (
          <p className={refund === "no_payments" ? "muted" : "error"}>{t.refund.errors[refund]}</p>
        ) : (
          <RefundSteps
            state={refund}
            attempt={attempt}
            full={full}
            typed={query.amount}
            requested={query.requested ? asked : undefined}
          />
        )}
      </article>
    </>
  );
}
