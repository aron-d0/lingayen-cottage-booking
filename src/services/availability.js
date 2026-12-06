import { all, run, nowIso } from '../db/client.js';
import { DATE_HOLDING_STATUSES, UNPAID_HOLD_HOURS } from './bookingRules.js';

// "Does this booking still hold its dates?" is asked in three places (the
// overlap check when booking, the overlap check when changing dates, and
// the public availability calendar), so the answer lives here once.
//
// A booking holds its dates if it is pending, confirmed or checked in,
// EXCEPT a pending booking older than UNPAID_HOLD_HOURS with no payment:
// that one has lapsed, and its dates are free for the next guest.

export const holdCutoffIso = (now = Date.now()) => new Date(now - UNPAID_HOLD_HOURS * 60 * 60 * 1000).toISOString();

const statusList = DATE_HOLDING_STATUSES.map((status) => `'${status}'`).join(', ');

/** SQL condition (plus its one argument) true for bookings that still hold their dates. */
export function holdsDates(alias = 'b') {
  return {
    sql: `${alias}.status IN (${statusList})
      AND NOT (${alias}.status = 'pending' AND ${alias}.created_at < ?
               AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = ${alias}.id AND p.status = 'paid'))`,
    args: [holdCutoffIso()],
  };
}

/** Date ranges already taken for a unit between `from` and `to` (public: no guest details). */
export async function getBookedRanges(db, unitId, { from, to }) {
  const hold = holdsDates('b');
  return all(
    db,
    `SELECT b.check_in AS checkIn, b.check_out AS checkOut FROM bookings b
      WHERE b.unit_id = ? AND b.check_in < ? AND ? < b.check_out AND ${hold.sql}
      ORDER BY b.check_in`,
    [unitId, to, from, ...hold.args],
  );
}

/**
 * Mark lapsed unpaid bookings as "expired" so staff see an accurate list.
 * Runs before booking lists and new bookings are processed, so no
 * background timer is needed. (The SQL above already ignores lapsed holds,
 * so availability is correct even between sweeps.)
 */
export async function expireStaleBookings(db) {
  const { changes } = await run(
    db,
    `UPDATE bookings SET status = 'expired', updated_at = ?
      WHERE status = 'pending' AND created_at < ?
        AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = bookings.id AND p.status = 'paid')`,
    [nowIso(), holdCutoffIso()],
  );
  return changes;
}
