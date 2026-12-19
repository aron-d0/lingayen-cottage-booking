// Date helpers. Dates are YYYY-MM-DD strings; math is done in UTC.

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Parse "YYYY-MM-DD" into a UTC Date, or return null if it isn't a real date. */
export function parseIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  // Reject impossible dates like 2026-02-31.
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

/** Check-out day is free for the next guest, so back-to-back stays don't overlap. */
export function rangesOverlap(a, b) {
  return a.checkIn < b.checkOut && b.checkIn < a.checkOut;
}

/** Today's date at the resort, regardless of where the server runs (Railway is in the US). */
export function todayInManila(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(now);
}
