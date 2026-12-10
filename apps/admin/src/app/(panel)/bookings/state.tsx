import { strings } from "@/lib/strings";
import { bookingState, type Booking } from "@dune-prime/core/domain/booking";

/** What a booking is now; one that still has to be refunded stands out. */
export function BookingState({ booking }: { booking: Booking }) {
  const state = bookingState(booking);
  const t = strings.bookings;
  return (
    <>
      {state === "conflict" ? (
        booking.refunded < booking.amount ? (
          <span className="badge">{t.states.conflict}</span>
        ) : (
          <small>{t.conflictRefunded}</small>
        )
      ) : (
        <small>{t.states[state]}</small>
      )}
      {booking.disputedAt ? <span className="badge">{t.disputed}</span> : null}
    </>
  );
}
