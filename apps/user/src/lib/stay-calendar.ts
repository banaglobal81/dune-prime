/**
 * The date rules of the booking calendar. Dates are YYYY-MM-DD strings (Dubai calendar days) and
 * are only ever handled as UTC, so the visitor's time zone cannot shift them.
 */

/** The price of each night by date, as in `RoomCalendar`. */
type Nights = Record<string, number | null>;

const DAY_MS = 86_400_000;
const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (date: Date) => date.toISOString().slice(0, 10);

export const addDays = (day: string, days: number) =>
  toDay(new Date(toDate(day).getTime() + days * DAY_MS));

/** "2026-12" plus a number of months. */
export function addMonths(month: string, months: number): string {
  const date = toDate(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return toDay(date).slice(0, 7);
}

/** The days of a month, and how many cells stay empty before the 1st in a Sunday-first week. */
export function monthGrid(month: string): { offset: number; days: string[] } {
  const first = `${month}-01`;
  const days: string[] = [];
  for (let day = first; day.startsWith(month); day = addDays(day, 1)) days.push(day);
  return { offset: toDate(first).getUTCDay(), days };
}

/**
 * The nights of a stay from check-in to check-out, or null when it cannot be booked: every night
 * must be free, at most `maxNights`. The check-out day itself is not a night.
 */
export function stayBetween(
  nights: Nights,
  checkIn: string,
  checkOut: string,
  maxNights: number,
): { count: number; total: number } | null {
  let count = 0;
  let total = 0;
  for (let night = checkIn; night < checkOut; night = addDays(night, 1)) {
    const price = nights[night];
    if (!price || count === maxNights) return null;
    count += 1;
    total += price;
  }
  return count ? { count, total } : null;
}
