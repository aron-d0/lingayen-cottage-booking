import { badRequest } from '../utils/httpError.js';
import { addDays, eachNight, nightsBetween, parseIsoDate } from '../utils/dates.js';
import { roundPeso } from '../utils/money.js';

// Pricing rules for every stay. The browser only ever *displays* these
// numbers; the server recomputes the total from the database rate when a
// booking is saved, so a tampered request can't lower the price.

export const PRICING_RULES = Object.freeze({
  holidaySurcharge: 0.3, // Philippine public holidays (Nager.Date): +30%; every other day is the base rate
  downPaymentRate: 0.3, // 30% of the total confirms a booking
});

export const STAY_LIMITS = Object.freeze({
  maxNights: 14, // longest single booking, in days
  maxDaysAhead: 365,
});

/**
 * Check a requested stay's dates and return the number of days charged.
 * Cottages and rooms work the same way: check-in day included, check-out
 * day not, so Dec 12 → Dec 13 is 1 day. Each problem is a 400 whose
 * `fields` names the date input it belongs to, so the page shows it there.
 */
export function validateStayDates(checkIn, checkOut, today) {
  const fail = (field, message) => badRequest(message, { [field]: message });
  if (!parseIsoDate(checkIn)) throw fail('checkIn', 'Check-in must be a valid date (YYYY-MM-DD).');
  if (!parseIsoDate(checkOut)) throw fail('checkOut', 'Check-out must be a valid date (YYYY-MM-DD).');
  if (checkIn < today) throw fail('checkIn', "Check-in can't be in the past.");
  if (checkOut <= checkIn) throw fail('checkOut', 'Check-out must be at least one day after check-in.');
  if (checkIn > addDays(today, STAY_LIMITS.maxDaysAhead)) throw fail('checkIn', `Bookings open up to ${STAY_LIMITS.maxDaysAhead} days ahead.`);
  const days = nightsBetween(checkIn, checkOut);
  if (days > STAY_LIMITS.maxNights) {
    throw fail('checkOut', `A single booking can be at most ${STAY_LIMITS.maxNights} days. Split longer stays into two bookings.`);
  }
  return days;
}

/** The rate for one day (cottage) or night (room), and why: a holiday rate, or the unit's base rate. */
export function nightlyRate(baseRate, date, holidays) {
  if (holidays.has(date)) {
    return {
      date,
      type: 'holiday',
      label: holidays.get(date),
      rate: roundPeso(baseRate * (1 + PRICING_RULES.holidaySurcharge)),
    };
  }
  return { date, type: 'regular', label: 'Regular', rate: baseRate };
}

/**
 * Price a stay day by day: each cottage day or room night is priced on its own date.
 *
 * @param {number} baseRate             the unit's base rate in pesos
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
