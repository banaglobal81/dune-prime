import Link from "next/link";
import { redirect } from "next/navigation";

import { strings } from "@/lib/strings";
import { PAGE_SIZE } from "@/server/panel";
import { LOGIN_PATH, requireAdmin } from "@/server/session";
import { money, ROOM_NAMES } from "@dune-prime/core/domain/booking";

import { BookingState } from "./state";

const t = strings.bookings;

const href = (past: boolean, page = 1) => {
  const search = new URLSearchParams({
    ...(past ? { past: "1" } : {}),
    ...(page > 1 ? { page: String(page) } : {}),
  }).toString();
  return search ? `/bookings?${search}` : "/bookings";
};

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ past?: string; page?: string }>;
}) {
  const params = await searchParams;
  const past = params.past === "1";
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  const { panel, token } = await requireAdmin();
  const data = await panel.listBookings(token, { past, page });
  if (!data.ok) redirect(LOGIN_PATH);

  return (
    <>
      <h1>{t.title}</h1>
      <nav className="filters">
        <Link href={href(false)} aria-current={past ? undefined : "page"}>
          {t.coming}
        </Link>
        <Link href={href(true)} aria-current={past ? "page" : undefined}>
          {t.past}
        </Link>
      </nav>
      <p className="muted">{t.total(data.total)}</p>
      {data.bookings.length === 0 ? <p>{t.empty}</p> : null}
      {data.bookings.map((booking) => (
        <article key={booking.id} className="card stack">
          <h2>
            {booking.guest.name} <BookingState booking={booking} />
          </h2>
          <p>
            <a href={`mailto:${encodeURIComponent(booking.guest.email)}`}>{booking.guest.email}</a>
          </p>
          <p>{ROOM_NAMES[booking.roomId]}</p>
          <p>
            <strong>{t.stay(booking.checkIn, booking.checkOut, booking.nightly.length)}</strong>
          </p>
          <p>
            {t.amount} {money(booking.amount, booking.currency)}
            {booking.refunded
              ? ` · ${t.refunded} ${money(booking.refunded, booking.currency)}`
              : ""}
          </p>
          {booking.note ? (
            <p className="message">
              {t.note}: {booking.note}
            </p>
          ) : null}
          <p>
            <Link href={`/bookings/${booking.id}`} prefetch={false}>
              {t.open}
            </Link>
          </p>
        </article>
      ))}
      <p className="pager">
        {page > 1 ? <Link href={href(past, page - 1)}>{strings.inquiries.previous}</Link> : null}
        {page * PAGE_SIZE < data.total ? (
          <Link href={href(past, page + 1)}>{strings.inquiries.next}</Link>
        ) : null}
      </p>
    </>
  );
}
