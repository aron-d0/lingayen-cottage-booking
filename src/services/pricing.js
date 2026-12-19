import { badRequest } from '../utils/httpError.js';
import { addDays, eachNight, nightsBetween, parseIsoDate } from '../utils/dates.js';
import { roundPeso } from '../utils/money.js';

// Pricing rules. The server always recomputes the total.

export const PRICING_RULES = Object.freeze({
  holidaySurcharge: 0.3, // Philippine public holidays (Nager.Date): +30%; every other day is the base rate
  downPaymentRate: 0.3, // 30% of the total confirms a booking
});

export const STAY_LIMITS = Object.freeze({
  maxNights: 14, // longest single booking, in days
  maxDaysAhead: 365,
});

/** Validate stay dates and return the number of days. */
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

/** Rate for one day: holiday rate or base rate. */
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

/** Price a stay day by day. */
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
