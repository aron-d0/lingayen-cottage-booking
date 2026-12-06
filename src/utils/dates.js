// Date helpers for stay ranges. These are deliberately synchronous, pure
// functions: they only do arithmetic on strings already in memory, so
// there is nothing to wait for and nothing that could block the server.
//
// All booking dates are plain calendar dates ("2026-12-24") with no time
// or timezone. Doing the math in UTC avoids the classic bug where a
// local-time Date shifts a day across a DST or timezone boundary.

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Parse "YYYY-MM-DD" into a UTC Date, or return null if it isn't a real date. */
export function parseIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  // new Date('2026-02-31') rolls over to March 3rd instead of failing, so
  // compare the round trip to reject impossible dates.
  return Number.isNaN(date.getTime()) || toIsoDate(date) !== value ? null : date;
}

export const toIsoDate = (date) => date.toISOString().slice(0, 10);

export function addDays(isoDate, days) {
  const date = parseIsoDate(isoDate);
  return toIsoDate(new Date(date.getTime() + days * DAY_MS));
}

/** Number of nights between check-in and check-out (check-out day is not a night). */
export function nightsBetween(checkIn, checkOut) {
  return Math.round((parseIsoDate(checkOut) - parseIsoDate(checkIn)) / DAY_MS);
}

/** Every night of a stay, e.g. 24th → 26th gives ["…-24", "…-25"]. */
export function eachNight(checkIn, checkOut) {
  const nights = [];
  for (let day = checkIn; day < checkOut; day = addDays(day, 1)) {
    nights.push(day);
  }
  return nights;
}

/** Saturday and Sunday are weekend days at the resort (day-trippers peak then). */
export function isWeekend(isoDate) {
  const weekday = parseIsoDate(isoDate).getUTCDay();
  return weekday === 0 || weekday === 6;
}

/**
 * Two stays overlap when each starts before the other ends. Check-out day
 * is free for the next guest, so 24→26 and 26→28 do NOT overlap: that
 * same-day turnover is normal for a resort.
 */
export function rangesOverlap(a, b) {
  return a.checkIn < b.checkOut && b.checkIn < a.checkOut;
}

/** Today's date at the resort, regardless of where the server runs (Railway is in the US). */
export function todayInManila(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(now);
}
