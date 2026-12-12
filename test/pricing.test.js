import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { nightlyRate, PRICING_RULES, quoteStay, STAY_LIMITS, validateStayDates } from '../src/services/pricing.js';
import { addDays } from '../src/utils/dates.js';

const holidays = new Map([['2026-12-25', 'Christmas Day']]);

describe('nightlyRate', () => {
  test('a regular day costs the base rate', () => {
    assert.deepEqual(nightlyRate(1000, '2026-12-09', holidays), { date: '2026-12-09', type: 'regular', label: 'Regular', rate: 1000 });
  });
  test('a Saturday that is not a holiday also costs the base rate (no weekend surcharge)', () => {
    assert.equal(nightlyRate(1000, '2026-12-12', holidays).rate, 1000);
    assert.equal(PRICING_RULES.weekendSurcharge, undefined);
  });
  test('a holiday adds the holiday surcharge', () => {
    const night = nightlyRate(1000, '2026-12-25', holidays);
    assert.equal(night.type, 'holiday');
    assert.equal(night.label, 'Christmas Day');
    assert.equal(night.rate, 1300);
  });
  test('boundary: the day after a holiday is back to the base rate', () => {
    assert.equal(nightlyRate(1000, '2026-12-26', holidays).rate, 1000);
  });
});

describe('quoteStay', () => {
  test('totals each night and takes 30% as the down payment', () => {
    // Thu 24 (2800) + Fri 25 Christmas (3640, +30%) + Sat 26 (2800)
    const quote = quoteStay({ baseRate: 2800, checkIn: '2026-12-24', checkOut: '2026-12-27', holidays });
    assert.equal(quote.nights, 3);
    assert.equal(quote.total, 2800 + 3640 + 2800);
    assert.equal(quote.downPayment, Math.round(quote.total * 0.3));
    assert.equal(quote.balance, quote.total - quote.downPayment);
  });
  test('rejects a unit without a valid rate', () => {
    assert.throws(() => quoteStay({ baseRate: 0, checkIn: '2026-12-24', checkOut: '2026-12-25' }), /no valid rate/);
  });
  test('boundary: down payment is rounded to whole pesos', () => {
    const quote = quoteStay({ baseRate: 1001, checkIn: '2026-12-09', checkOut: '2026-12-10' });
    assert.equal(quote.downPayment, 300); // 300.3 → 300
    assert.ok(Number.isInteger(quote.downPayment));
  });
});

describe('validateStayDates', () => {
  const today = '2026-12-07';
  test('accepts a normal future stay and returns the night count', () => {
    assert.equal(validateStayDates('2026-12-20', '2026-12-22', today), 2);
  });
  test('rejects check-in in the past', () => {
    assert.throws(() => validateStayDates('2026-12-06', '2026-12-08', today), /past/);
  });
  test('rejects check-out on or before check-in', () => {
    assert.throws(() => validateStayDates('2026-12-20', '2026-12-20', today), /at least one day after/);
    assert.throws(() => validateStayDates('2026-12-20', '2026-12-18', today), /at least one day after/);
  });
  test('one rule for cottages and rooms: days from check-in up to the check-out day', () => {
    assert.equal(validateStayDates('2026-12-20', '2026-12-21', today), 1); // the check-out day is not charged
    assert.throws(() => validateStayDates('2026-12-20', addDays('2026-12-20', STAY_LIMITS.maxNights + 1), today), /at most 14 days\./);
  });
  test('each date problem names the input it belongs to', () => {
    const fieldsOf = (fn) => {
      try {
        fn();
      } catch (error) {
        return Object.keys(error.details ?? {});
      }
      return [];
    };
    assert.deepEqual(
      fieldsOf(() => validateStayDates(addDays(today, -1), today, today)),
      ['checkIn'],
    );
    assert.deepEqual(
      fieldsOf(() => validateStayDates('2026-12-20', '2026-12-20', today)),
      ['checkOut'],
    );
    assert.deepEqual(
      fieldsOf(() => validateStayDates('2026-12-20', addDays('2026-12-20', 15), today)),
      ['checkOut'],
    );
  });
  test('rejects malformed dates', () => {
    assert.throws(() => validateStayDates('20-12-2026', '2026-12-22', today), /valid date/);
  });
  test('boundary: check-in today is allowed', () => {
    assert.equal(validateStayDates(today, addDays(today, 1), today), 1);
  });
  test('boundary: exactly the maximum nights is allowed, one more is not', () => {
    assert.equal(validateStayDates('2026-12-20', addDays('2026-12-20', STAY_LIMITS.maxNights), today), STAY_LIMITS.maxNights);
    assert.throws(() => validateStayDates('2026-12-20', addDays('2026-12-20', STAY_LIMITS.maxNights + 1), today), /at most/);
  });
  test('boundary: bookings open exactly 365 days ahead, not 366', () => {
    assert.doesNotThrow(() => validateStayDates(addDays(today, 365), addDays(today, 366), today));
    assert.throws(() => validateStayDates(addDays(today, 366), addDays(today, 367), today), /days ahead/);
  });
});
