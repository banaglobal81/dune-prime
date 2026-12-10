import Link from "next/link";
import { redirect } from "next/navigation";

import { saveRoom, setRoomDates } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { shortAed } from "@/lib/format";
import { strings } from "@/lib/strings";
import { LOGIN_PATH, requireAdmin } from "@/server/session";
import {
  aed,
  bookingState,
  nightlyPrice,
  ROOM_NAMES,
  type Room,
  type RoomId,
} from "@dune-prime/core/domain/booking";
import type { AdminNight } from "@dune-prime/core/services/BookingService";

const t = strings.rooms;

const href = (roomId: RoomId, month: string) => `/rooms?room=${roomId}&month=${month}#calendar`;

function shiftMonth(month: string, by: number) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year!, number! - 1 + by, 1)).toISOString().slice(0, 7);
}

/** The price and the switch: the quickest thing to change, so it comes first. */
function RoomForm({ room }: { room: Room }) {
  const price = nightlyPrice(room);
  return (
    <article className="card stack">
      <h2>
        {ROOM_NAMES[room.id]}{" "}
        <small>{!room.open ? t.stateClosed : price === null ? t.stateNoPrice : t.stateOpen}</small>
      </h2>
      {price === null ? null : <p>{t.nightly(aed(price))}</p>}
      <ActionForm action={saveRoom} className="stack narrow" keepInput>
        <input type="hidden" name="id" value={room.id} />
        <label>
          {t.annualRent}
          <input
            name="annualRent"
            inputMode="decimal"
            pattern="\d{1,7}(\.\d{1,2})?"
            defaultValue={room.annualRent === null ? "" : String(room.annualRent / 100)}
            autoComplete="off"
          />
        </label>
        <label>
          {t.multiplier}
          <input
            name="multiplier"
            type="number"
            min={1}
            max={10}
            step={0.01}
            defaultValue={room.multiplier / 100}
            required
          />
        </label>
        <span className="muted">{t.priceHelp}</span>
        <label className="check">
          <input name="open" type="checkbox" role="switch" defaultChecked={room.open} />
          {t.open}
        </label>
        <button type="submit">{strings.save}</button>
      </ActionForm>
    </article>
  );
}

function Night({ night, today }: { night: AdminNight; today: string }) {
  const { booking, blocked, special, price } = night;
  const kind = booking ? "booked" : blocked ? "blocked" : special ? "special" : "";
  return (
    <td className={`${kind}${night.night < today ? " past" : ""}`}>
      <span className="day" aria-label={t.day(Number(night.night.slice(8)))}>
        {Number(night.night.slice(8))}
      </span>
      {booking ? (
        bookingState(booking) === "unpaid" ? (
          <span>{t.paying}</span>
        ) : (
          <Link href={`/bookings/${booking.id}`} prefetch={false} title={booking.guest.name}>
            {booking.guest.name}
          </Link>
        )
      ) : blocked ? (
        <span>{t.blocked}</span>
      ) : (
        <>
          <span>{price === null ? "—" : shortAed(price)}</span>
          {special ? <span className="mark">{t.special}</span> : null}
        </>
      )}
    </td>
  );
}

function Calendar({ nights, today }: { nights: AdminNight[]; today: string }) {
  const offset = new Date(`${nights[0]!.night}T00:00:00Z`).getUTCDay();
  const cells = [...Array<null>(offset).fill(null), ...nights];
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, i) =>
    Array.from({ length: 7 }, (_, day) => cells[i * 7 + day] ?? null),
  );
  return (
    <table className="calendar">
      <thead>
        <tr>
          {t.weekdays.map((day) => (
            <th key={day} scope="col">
              {day}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week, i) => (
          <tr key={i}>
            {week.map((night, day) =>
              night ? <Night key={night.night} night={night} today={today} /> : <td key={day} />,
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function RoomsPage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string; month?: string }>;
}) {
  const params = await searchParams;
  const { panel, token } = await requireAdmin();
  const data = await panel.roomCalendar(token, { roomId: params.room, month: params.month });
  if (!data.ok) redirect(LOGIN_PATH);
  const { rooms, roomId, month, today, nights } = data;
  const [year, number] = month.split("-").map(Number);
  const room = rooms.find((r) => r.id === roomId);

  return (
    <>
      <h1>{t.title}</h1>
      <div className="rooms">
        {rooms.map((r) => (
          <RoomForm key={r.id} room={r} />
        ))}
      </div>
      <p className="notice">{t.blockNote}</p>

      <h2 id="calendar">{t.calendar}</h2>
      <nav className="filters">
        {rooms.map((r) => (
          <Link
            key={r.id}
            href={href(r.id, month)}
            aria-current={r.id === roomId ? "page" : undefined}
          >
            {ROOM_NAMES[r.id]}
          </Link>
        ))}
      </nav>
      <nav className="filters">
        <Link href={href(roomId, shiftMonth(month, -1))}>{t.previous}</Link>
        <strong>{t.month(year!, number!)}</strong>
        <Link href={href(roomId, shiftMonth(month, 1))}>{t.next}</Link>
      </nav>
      {room && !room.open ? <p className="error">{t.closedNote}</p> : null}
      <Calendar nights={nights} today={today} />
      <p className="muted">{t.legend}</p>

      <article className="card stack">
        <h2>
          {t.change} <small>{ROOM_NAMES[roomId]}</small>
        </h2>
        {/* The key empties what was typed for the other room. */}
        <ActionForm key={roomId} action={setRoomDates} className="stack narrow" keepInput>
          <input type="hidden" name="roomId" value={roomId} />
          <label>
            {t.from}
            <input name="from" type="date" required />
          </label>
          <label>
            {t.to}
            <input name="to" type="date" required />
          </label>
          <label>
            {t.specialPrice}
            <input
              name="price"
              inputMode="decimal"
              pattern="\d{1,7}(\.\d{1,2})?"
              autoComplete="off"
            />
          </label>
          <div className="filters">
            <button type="submit" name="action" value="price">
              {t.setPrice}
            </button>
            <button type="submit" name="action" value="block" className="quiet">
              {t.block}
            </button>
            <button type="submit" name="action" value="open" className="quiet">
              {t.reset}
            </button>
          </div>
          <span className="muted">{t.changeHelp}</span>
        </ActionForm>
      </article>
    </>
  );
}
