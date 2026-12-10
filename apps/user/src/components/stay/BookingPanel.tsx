"use client";

import Link from "next/link";
import { BOOKING_CURRENCIES, type BookingCurrency } from "@dune-prime/core/domain/booking";
import { AED_PER_USD } from "@dune-prime/core/domain/dirham";
import { useContext, useState, type FormEvent } from "react";

import formStyles from "@/components/inquiry/InquiryForm.module.css";
import { Button, ButtonLink } from "@/components/ui/Button";
import { BOOKING_API, formatAed, formatPrice, type RoomCalendar } from "@/lib/bookings";
import { localizedPath } from "@/lib/i18n/routes";
import type { Catalog } from "@/lib/i18n/server";
import { languageByCode, type LanguageCode } from "@/lib/languages";
import { addMonths, monthGrid, stayBetween } from "@/lib/stay-calendar";
import { fill } from "@/lib/vouchers";
import { RoomsContext } from "./RoomsProvider";
import styles from "./Stay.module.css";

type Copy = Catalog["stay"];
type Failure = keyof Copy["errors"];

/** The error codes of `BOOKING_API.checkout`; `signed_out` goes to the log-in page instead. */
const FAILURES: Record<string, Failure> = {
  taken: "taken",
  changed: "changed",
  limit: "limit",
  invalid: "invalid",
  rate_limited: "rateLimited",
  unavailable: "unavailable",
};
/** After these the calendar on screen is out of date. */
const STALE: ReadonlySet<Failure> = new Set(["taken", "changed", "invalid"]);

interface Selection {
  checkIn: string;
  checkOut?: string;
}

/** YYYY-MM-DD written out. Gregorian everywhere, like the dates on the account page. */
function dateFormat(locale: LanguageCode, options: Intl.DateTimeFormatOptions) {
  const format = new Intl.DateTimeFormat(`${languageByCode(locale).hreflang}-u-ca-gregory`, {
    timeZone: "UTC",
    ...options,
  });
  return (day: string) => format.format(new Date(`${day}T00:00:00Z`));
}

/**
 * Short enough for a calendar cell on a phone: the number alone. The currency is named above the
 * calendar and in the cell's label.
 */
function cellPrice(locale: LanguageCode, fils: number): string {
  const digits = fils % 100 ? 2 : 0;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(fils / 100);
}

interface Props {
  roomId: RoomCalendar["id"];
  locale: LanguageCode;
  copy: Copy;
  /** The booking terms with their figures filled in. */
  terms: string[];
  maxNights: number;
}

/** The calendar of one home, and payment for the dates picked in it. */
export function BookingPanel({ roomId, locale, copy, terms, maxNights }: Props) {
  const { list, signedIn, failed, reload } = useContext(RoomsContext);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [currency, setCurrency] = useState<BookingCurrency>("aed");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  if (!list) {
    return failed ? (
      <p className={formStyles.formError} role="alert">
        {copy.errors.failed}
      </p>
    ) : (
      <p className={styles.note}>{copy.loading}</p>
    );
  }

  const nights = list.rooms.find((room) => room.id === roomId)?.nights ?? {};
  const firstFree = Object.keys(nights)
    .sort()
    .find((night) => nights[night]);
  const alert = (
    <p className={formStyles.formError} role="alert">
      {failure ? copy.errors[failure] : null}
    </p>
  );
  if (!list.bookingOpen || !firstFree) {
    return (
      <>
        {alert}
        <p className={styles.note}>
          {copy.closed} <Link href={localizedPath(locale, "home", "contact")}>{copy.inquire}</Link>
        </p>
      </>
    );
  }

  const { checkIn, checkOut } = selection ?? {};
  // A reload can take away nights that were picked; the selection then no longer counts.
  const stay = checkIn && checkOut ? stayBetween(nights, checkIn, checkOut, maxNights) : null;
  const picking = Boolean(checkIn && !checkOut);
  const canCheckOut = (day: string) =>
    picking && day > checkIn! && Boolean(stayBetween(nights, checkIn!, day, maxNights));

  const pick = (day: string) => {
    setFailure(null);
    if (canCheckOut(day)) setSelection({ checkIn: checkIn!, checkOut: day });
    else if (nights[day]) setSelection({ checkIn: day });
  };

  const minMonth = list.first.slice(0, 7);
  // The day after the last night is still needed as a check-out day.
  const maxMonth = list.last.slice(0, 7);
  const shown = month ?? firstFree.slice(0, 7);
  const t = copy.calendar;
  const longDate = dateFormat(locale, { dateStyle: "full" });
  const shortDate = dateFormat(locale, { dateStyle: "medium" });
  const monthName = dateFormat(locale, { month: "long", year: "numeric" });
  const weekday = dateFormat(locale, { weekday: "narrow" });
  // 2023-01-01 was a Sunday.
  const weekdays = monthGrid("2023-01").days.slice(0, 7).map(weekday);

  const book = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!checkIn || !checkOut || !stay) return;
    const data = new FormData(event.currentTarget);
    if (data.get("agreed") !== "on") {
      setFailure("agree");
      return;
    }
    setFailure(null);
    setSending(true);
    const response = await fetch(BOOKING_API.checkout, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roomId,
        checkIn,
        checkOut,
        amount: stay.total,
        currency,
        agreed: true,
        locale,
        note: data.get("note"),
      }),
    }).catch(() => null);
    if (response?.status === 401) {
      window.location.assign(localizedPath(locale, "login"));
      return;
    }
    const result = (await response?.json().catch(() => null)) as {
      url?: string;
      error?: string;
    } | null;
    if (response?.ok && result?.url) {
      window.location.assign(result.url);
      return;
    }
    const reason = FAILURES[result?.error ?? ""] ?? "failed";
    if (STALE.has(reason)) {
      await reload();
      setSelection(null);
    }
    setFailure(reason);
    setSending(false);
  };

  const monthView = (value: string, extra?: string) => {
    const { offset, days } = monthGrid(value);
    const labelId = `${roomId}-${value}`;
    return (
      <div
        className={[styles.month, extra].filter(Boolean).join(" ")}
        role="group"
        aria-labelledby={labelId}
      >
        <h4 id={labelId} className={styles.monthName}>
          {monthName(`${value}-01`)}
        </h4>
        <div className={styles.days}>
          {weekdays.map((name, index) => (
            <span key={index} className={styles.weekday} aria-hidden="true">
              {name}
            </span>
          ))}
          {Array.from({ length: offset }, (_, index) => (
            <span key={`empty-${index}`} />
          ))}
          {days.map((day) => {
            const price = nights[day];
            const out = canCheckOut(day);
            const edge = day === checkIn ? t.checkIn : day === checkOut ? t.checkOut : null;
            const detail = price
              ? formatAed(locale, price)
              : out || day === checkOut
                ? t.checkOutOnly
                : t.unavailable;
            return (
              <button
                key={day}
                type="button"
                className={styles.day}
                // The chosen check-out stays enabled, so that it does not lose keyboard focus.
                disabled={!price && !out && day !== checkOut}
                aria-pressed={Boolean(edge)}
                aria-label={[longDate(day), edge, detail].filter(Boolean).join(", ")}
                data-range={checkIn && checkOut && day > checkIn && day < checkOut ? "" : undefined}
                data-taken={!price && day >= list.first && day <= list.last ? "" : undefined}
                onClick={() => pick(day)}
              >
                <span className={styles.number}>{Number(day.slice(8))}</span>
                <span className={styles.price}>{price ? cellPrice(locale, price) : ""}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className={styles.booking}>
      <h3 className={styles.label}>{t.title}</h3>
      <div className={styles.monthNav}>
        <button
          type="button"
          aria-label={t.previous}
          disabled={shown <= minMonth}
          onClick={() => setMonth(addMonths(shown, -1))}
        >
          <span aria-hidden="true">←</span>
        </button>
        <button
          type="button"
          aria-label={t.next}
          disabled={shown >= maxMonth}
          onClick={() => setMonth(addMonths(shown, 1))}
        >
          <span aria-hidden="true">→</span>
        </button>
      </div>
      <div className={styles.months}>
        {monthView(shown)}
        {monthView(addMonths(shown, 1), styles.secondMonth)}
      </div>
      <p className={styles.note}>USD 1 = AED {AED_PER_USD}</p>

      <p className={stay ? "visually-hidden" : styles.note} role="status">
        {stay
          ? `${shortDate(checkIn!)} – ${shortDate(checkOut!)}, ${t.nights}: ${stay.count}, ${t.total}: ${formatPrice(locale, stay.total, currency)}`
          : picking
            ? fill(t.pickCheckOut, { date: shortDate(checkIn!), max: maxNights })
            : t.pickCheckIn}
      </p>
      {/* While the form is shown, a refusal appears under its button. */}
      {stay && signedIn ? null : alert}
      {selection ? (
        <button
          type="button"
          className={styles.textButton}
          onClick={() => {
            setSelection(null);
            setFailure(null);
          }}
        >
          {t.clear}
        </button>
      ) : null}

      {stay ? (
        <div className={styles.checkout}>
          <dl className={styles.summary}>
            <dt>{t.checkIn}</dt>
            <dd>{shortDate(checkIn!)}</dd>
            <dt>{t.checkOut}</dt>
            <dd>{shortDate(checkOut!)}</dd>
            <dt>{t.nights}</dt>
            <dd>{stay.count}</dd>
            <dt>{t.total}</dt>
            <dd className={styles.total}>{formatPrice(locale, stay.total, currency)}</dd>
          </dl>
          <fieldset className={styles.currency}>
            <legend>{copy.payIn}</legend>
            {BOOKING_CURRENCIES.map((code) => (
              <label key={code}>
                <input
                  type="radio"
                  name={`${roomId}-currency`}
                  checked={currency === code}
                  onChange={() => setCurrency(code)}
                />
                <span>{code.toUpperCase()}</span>
              </label>
            ))}
          </fieldset>
          <h4 className={styles.label}>{copy.termsTitle}</h4>
          <ul className={styles.terms}>
            {terms.map((term) => (
              <li key={term}>{term}</li>
            ))}
          </ul>
          {signedIn ? (
            <form onSubmit={book} className={styles.form} noValidate>
              <label className={styles.field}>
                {copy.note}
                <textarea name="note" rows={3} maxLength={500} />
              </label>
              <label className={styles.agree}>
                <input type="checkbox" name="agreed" />
                <span>{copy.agree}</span>
              </label>
              <Button type="submit" variant="solidOnDark" disabled={sending}>
                {sending ? copy.paying : copy.pay}
              </Button>
              {alert}
            </form>
          ) : (
            <div className={styles.form}>
              <ButtonLink href={localizedPath(locale, "login")} variant="outlineOnDark">
                {copy.login}
              </ButtonLink>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
