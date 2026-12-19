import { all } from '../db/client.js';
import { addDays, eachNight, nightsBetween, parseIsoDate } from '../utils/dates.js';
import { badRequest } from '../utils/httpError.js';
import { holdsDates } from './availability.js';
import { getHolidayCalendar } from './holidays.js';
import { PRICING_RULES } from './pricing.js';
import { roundPeso } from '../utils/money.js';
import { listUnits } from './unitService.js';

// The general availability calendar: for each date, which holiday it is
// (and so the holiday rate) and how many cottages and rooms are still
// free, plus each unit's booked dates for the week grid.
//
// "Booked" means exactly what booking checks: a booking that still holds
// its dates (holdsDates), so a lapsed unpaid booking shows as free here
// just as it would let a new guest book. Guest details never leave the
// server; the calendar only says a date is taken.

export const CALENDAR_MAX_DAYS = 42; // six weeks: one month view

export async function getCalendar(db, { from, to, kind, unitId }, today) {
  if (!parseIsoDate(from)) throw badRequest('Give a start date like 2026-12-01.', { from: 'Enter a date.' });
  if (!parseIsoDate(to)) throw badRequest('Give an end date like 2026-12-31.', { to: 'Enter a date.' });
  if (to < from) throw badRequest("The end date can't be before the start date.", { to: 'On or after the start date.' });
  const end = addDays(to, 1); // the range is inclusive; the maths below uses an exclusive end like a check-out date
  if (nightsBetween(from, end) > CALENDAR_MAX_DAYS) {
    throw badRequest(`The calendar shows at most ${CALENDAR_MAX_DAYS} days at a time.`, { to: `At most ${CALENDAR_MAX_DAYS} days after the start.` });
  }

  let units = await listUnits(db, { kind });
  if (unitId) units = units.filter((unit) => unit.id === unitId);
  const years = [...new Set([from.slice(0, 4), to.slice(0, 4)])].map(Number);
  const { holidays, degraded } = await getHolidayCalendar(years);

  const hold = holdsDates('b');
  const ranges = units.length
    ? await all(
        db,
        `SELECT b.unit_id AS unitId, b.check_in AS checkIn, b.check_out AS checkOut FROM bookings b
          WHERE b.unit_id IN (${units.map(() => '?').join(', ')}) AND b.check_in < ? AND ? < b.check_out AND ${hold.sql}
          ORDER BY b.unit_id, b.check_in`,
        [...units.map((unit) => unit.id), end, from, ...hold.args],
      )
    : [];
  const bookedOn = (unit, date) => ranges.some((range) => range.unitId === unit.id && range.checkIn <= date && date < range.checkOut);

  const days = eachNight(from, end).map((date) => {
    const counts = {};
    for (const type of ['cottage', 'room']) {
      const ofType = units.filter((unit) => unit.kind === type);
      counts[type] = { total: ofType.length, free: ofType.filter((unit) => !bookedOn(unit, date)).length };
    }
    return { date, holiday: holidays.get(date) ?? null, past: date < today, free: counts };
  });

  return {
    from,
    to,
    today,
    holidaysDegraded: degraded,
    units: units.map((unit) => ({
      id: unit.id,
      code: unit.code,
      name: unit.name,
      kind: unit.kind,
      capacity: unit.capacity,
      baseRate: unit.baseRate,
      holidayRate: roundPeso(unit.baseRate * (1 + PRICING_RULES.holidaySurcharge)), // same rule as pricing.nightlyRate
      cover: unit.photos[0] ?? null,
    })),
    booked: ranges,
    days,
  };
}
