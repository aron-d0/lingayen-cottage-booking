import { badRequest } from '../utils/httpError.js';
import { addDays, eachNight, isWeekend, nightsBetween, parseIsoDate } from '../utils/dates.js';
import { roundPeso } from '../utils/money.js';

// Pricing rules for every stay. The browser only ever *displays* these
// numbers; the server recomputes the total from the database rate when a
// booking is saved, so a tampered request can't lower the price.

export const PRICING_RULES = Object.freeze({
  weekendSurcharge: 0.2, // Saturdays and Sundays: +20%
  holidaySurcharge: 0.3, // Philippine public holidays: +30% (replaces the weekend surcharge, never stacks)
  downPaymentRate: 0.3, // 30% of the total confirms a booking
});

export const STAY_LIMITS = Object.freeze({
  maxNights: 14, // 14 days for a cottage, 14 nights for a room
  maxDaysAhead: 365,
});

/**
 * Check a requested stay's dates. Throws a 400 with a message a guest can
 * act on, or returns the number of days (cottage) or nights (room).
 *
 * Both kinds use the same date block, check-in day included and check-out
 * day not: a cottage on Sat 12 alone is 12 → 13 (one day of use, 8 AM to
 * 5 PM); a room for Sat 12 → Sun 13 is one night (in 2 PM, out 12 noon).
 * `kind` only changes the wording of the messages.
 */
export function validateStayDates(checkIn, checkOut, today, kind) {
  const word = kind === 'cottage' ? 'days' : kind === 'room' ? 'nights' : 'days or nights';
  if (!parseIsoDate(checkIn)) throw badRequest(`${kind === 'cottage' ? 'The date' : 'Check-in'} must be a valid date (YYYY-MM-DD).`);
  if (!parseIsoDate(checkOut)) throw badRequest('Check-out must be a valid date (YYYY-MM-DD).');
  if (checkIn < today) throw badRequest(kind === 'cottage' ? "The date can't be in the past." : "Check-in can't be in the past.");
  if (checkOut <= checkIn) {
    throw badRequest(kind === 'cottage' ? 'Book the cottage for at least one day.' : 'Check-out must be at least one day after check-in.');
  }
  if (checkIn > addDays(today, STAY_LIMITS.maxDaysAhead)) {
    throw badRequest(`Bookings open up to ${STAY_LIMITS.maxDaysAhead} days ahead.`);
  }
  const nights = nightsBetween(checkIn, checkOut);
  if (nights > STAY_LIMITS.maxNights) {
    throw badRequest(`A single booking can be at most ${STAY_LIMITS.maxNights} ${word}. Split longer stays into two bookings.`);
  }
  return nights;
}

/** The rate for one day (cottage) or night (room), and why. Holidays win over weekends. */
export function nightlyRate(baseRate, date, holidays) {
  if (holidays.has(date)) {
    return {
      date,
      type: 'holiday',
      label: holidays.get(date),
      rate: roundPeso(baseRate * (1 + PRICING_RULES.holidaySurcharge)),
    };
  }
  if (isWeekend(date)) {
    return { date, type: 'weekend', label: 'Weekend', rate: roundPeso(baseRate * (1 + PRICING_RULES.weekendSurcharge)) };
  }
  return { date, type: 'regular', label: 'Weekday', rate: baseRate };
}

/**
 * Price a stay day by day: each cottage day or room night is priced on its own date.
 *
 * @param {number} baseRate             the unit's weekday rate in pesos
 * @param {string} checkIn / checkOut   "YYYY-MM-DD"
 * @param {Map<string,string>} holidays date → holiday name
 * @returns {{ nights, breakdown, total, downPayment, balance }}
 */
export function quoteStay({ baseRate, checkIn, checkOut, holidays = new Map() }) {
  if (!Number.isInteger(baseRate) || baseRate <= 0) {
    throw badRequest('This unit has no valid rate set.');
  }
  const breakdown = eachNight(checkIn, checkOut).map((date) => nightlyRate(baseRate, date, holidays));
  const total = breakdown.reduce((sum, night) => sum + night.rate, 0);
  const downPayment = roundPeso(total * PRICING_RULES.downPaymentRate);

  return {
    nights: breakdown.length,
    breakdown,
    total,
    downPayment,
    balance: total - downPayment,
  };
}
