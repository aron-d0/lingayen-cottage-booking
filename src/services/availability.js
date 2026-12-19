import { all, run, nowIso } from '../db/client.js';
import { DATE_HOLDING_STATUSES, UNPAID_HOLD_HOURS } from './bookingRules.js';

// Whether a booking holds its dates: pending (unless lapsed), confirmed or checked in.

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

/** Mark lapsed unpaid bookings as expired. */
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
