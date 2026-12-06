import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { assertCanTransition, BOOKING_STATUSES, canTransition, isFinal, TRANSITIONS } from '../src/services/bookingRules.js';

const booking = (overrides = {}) => ({
  status: 'pending',
  checkIn: '2026-12-20',
  checkOut: '2026-12-22',
  downPayment: 1500,
  totalAmount: 5000,
  ...overrides,
});

// Every (from, to) pair: allowed exactly when TRANSITIONS lists it. This
// sweep catches any accidental edit to the workflow table.
describe('canTransition: every status pair', () => {
  for (const from of BOOKING_STATUSES) {
    for (const to of BOOKING_STATUSES) {
      const expected = TRANSITIONS[from].includes(to);
      test(`${from} → ${to} is ${expected ? 'allowed' : 'blocked'}`, () => {
        assert.equal(canTransition(from, to), expected);
      });
    }
  }
});

describe('isFinal', () => {
  test('checked_out, cancelled, no_show and expired are final', () => {
    for (const status of ['checked_out', 'cancelled', 'no_show', 'expired']) assert.equal(isFinal(status), true);
  });
  test('pending, confirmed and checked_in are not', () => {
    for (const status of ['pending', 'confirmed', 'checked_in']) assert.equal(isFinal(status), false);
  });
});

describe('assertCanTransition: business rules', () => {
  const staff = (extra) => ({ role: 'staff', today: '2026-12-20', amountPaid: 0, ...extra });

  test('confirming needs the full down payment', () => {
    assert.throws(() => assertCanTransition(booking(), 'confirmed', staff({ amountPaid: 1000 })), /still due/);
    assert.doesNotThrow(() => assertCanTransition(booking(), 'confirmed', staff({ amountPaid: 1500 })));
  });

  test('boundary: check-in is allowed on the check-in date, not the day before', () => {
    const confirmed = booking({ status: 'confirmed' });
    assert.throws(() => assertCanTransition(confirmed, 'checked_in', staff({ today: '2026-12-19' })), /opens on/);
    assert.doesNotThrow(() => assertCanTransition(confirmed, 'checked_in', staff({ today: '2026-12-20' })));
  });

  test('boundary: check-in is refused on the check-out date (the stay is over)', () => {
    assert.throws(() => assertCanTransition(booking({ status: 'confirmed' }), 'checked_in', staff({ today: '2026-12-22' })), /already ended/);
  });

  test('check-out needs the whole balance paid', () => {
    const inHouse = booking({ status: 'checked_in' });
    assert.throws(() => assertCanTransition(inHouse, 'checked_out', staff({ amountPaid: 4999 })), /remaining balance/);
    assert.doesNotThrow(() => assertCanTransition(inHouse, 'checked_out', staff({ amountPaid: 5000 })));
  });

  test('guests may cancel, but nothing else', () => {
    const guest = { role: 'guest', today: '2026-12-10', amountPaid: 0 };
    assert.doesNotThrow(() => assertCanTransition(booking(), 'cancelled', guest));
    assert.throws(
      () => assertCanTransition(booking({ status: 'confirmed' }), 'checked_in', guest),
      (error) => error.status === 403,
    );
  });

  test('boundary: a guest cannot cancel on the arrival day itself', () => {
    assert.throws(() => assertCanTransition(booking(), 'cancelled', { role: 'guest', today: '2026-12-20', amountPaid: 0 }), /front desk/);
  });

  test('a final status cannot be changed, with a 409', () => {
    assert.throws(
      () => assertCanTransition(booking({ status: 'checked_out' }), 'cancelled', staff()),
      (error) => error.status === 409,
    );
  });

  test('"expired" can only be set by the system, never by hand', () => {
    assert.throws(
      () => assertCanTransition(booking(), 'expired', staff()),
      (error) => error.status === 403,
    );
  });

  test('an unknown status is a 400', () => {
    assert.throws(
      () => assertCanTransition(booking(), 'teleported', staff()),
      (error) => error.status === 400,
    );
  });
});
