import { all, get, run, nowIso } from '../db/client.js';
import { bookingReference } from '../utils/codes.js';
import { todayInManila } from '../utils/dates.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/httpError.js';
import { assertCanTransition, isFinal, STATUS_LABELS } from './bookingRules.js';
import { quoteStay, validateStayDates } from './pricing.js';
import { getHolidayCalendar, yearsOfStay } from './holidays.js';
import { getUnit, listUnits } from './unitService.js';
import { expireStaleBookings, getBookedRanges, holdsDates } from './availability.js';
import { emitBookingEvent } from './events.js';
import { popularUnitIds } from './statsService.js';

// Bookings: quoting, creating, editing, status changes and deletion.
//
// The one rule this whole system exists for: a unit can never be booked
// twice for the same date. It is enforced in two layers:
//   1. a friendly pre-check (getQuote) so the guest sees "taken" before
//      filling anything in, and
//   2. the real guard: the INSERT itself only succeeds if no overlapping
//      booking exists, checked inside the same SQL statement. SQLite runs
//      one write at a time, so two guests pressing "Book" for the same
//      weekend in the same millisecond can't both pass. The second insert
//      changes 0 rows and gets a 409.

const isStaff = (user) => user.role === 'staff' || user.role === 'owner';

const BOOKING_SELECT = `
  SELECT b.*,
         u.code AS unit_code, u.name AS unit_name, u.kind AS unit_kind, u.capacity AS unit_capacity,
         g.name AS guest_name, g.email AS guest_email, g.phone AS guest_phone,
         COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.booking_id = b.id AND p.status = 'paid'), 0) AS amount_paid
    FROM bookings b
    JOIN units u ON u.id = b.unit_id
    JOIN users g ON g.id = b.guest_id`;

export function toBookingDto(row) {
  const amountPaid = Number(row.amount_paid);
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    statusLabel: STATUS_LABELS[row.status],
    checkIn: row.check_in,
    checkOut: row.check_out,
    nights: row.nights,
    guests: row.guests,
    totalAmount: row.total_amount,
    downPayment: row.down_payment,
    amountPaid,
    balance: row.total_amount - amountPaid,
    downPaymentDue: Math.max(0, row.down_payment - amountPaid),
    notes: row.notes,
    cancelReason: row.cancel_reason,
    checkedInAt: row.checked_in_at,
    checkedOutAt: row.checked_out_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    unit: { id: row.unit_id, code: row.unit_code, name: row.unit_name, kind: row.unit_kind, capacity: row.unit_capacity },
    guest: { id: row.guest_id, name: row.guest_name, email: row.guest_email, phone: row.guest_phone },
  };
}

/** Price and availability for a stay, without saving anything. Public. */
export async function getQuote(db, { unitId, checkIn, checkOut, guests }, today = todayInManila()) {
  const unit = await getUnit(db, unitId);
  validateStayDates(checkIn, checkOut, today);
  if (guests > unit.capacity) {
    const message = `${unit.name} fits up to ${unit.capacity} guests.`;
    throw badRequest(message, { guests: message });
  }
  const { holidays, degraded } = await getHolidayCalendar(yearsOfStay(checkIn, checkOut));
  const quote = quoteStay({ baseRate: unit.baseRate, checkIn, checkOut, holidays });
  const taken = await getBookedRanges(db, unit.id, { from: checkIn, to: checkOut });

  return {
    unit: { id: unit.id, code: unit.code, name: unit.name, kind: unit.kind, capacity: unit.capacity, baseRate: unit.baseRate },
    checkIn,
    checkOut,
    guests,
    ...quote,
    available: taken.length === 0,
    holidaysDegraded: degraded,
  };
}

/**
 * Search: every active unit that fits the group, priced for the dates and
 * marked available or not. One holiday lookup serves all units.
 */
export async function searchStays(db, { checkIn, checkOut, guests, kind }, today = todayInManila()) {
  validateStayDates(checkIn, checkOut, today);
  const units = await listUnits(db, { kind, minGuests: guests });
  const { holidays, degraded } = await getHolidayCalendar(yearsOfStay(checkIn, checkOut));

  const results = await Promise.all(
    units.map(async (unit) => {
      const taken = await getBookedRanges(db, unit.id, { from: checkIn, to: checkOut });
      const quote = quoteStay({ baseRate: unit.baseRate, checkIn, checkOut, holidays });
      return { unit, available: taken.length === 0, total: quote.total, downPayment: quote.downPayment, nights: quote.nights };
    }),
  );
  // Available first, then cheapest. The three units booked most over the
  // last 30 days carry a "Popular" tag, so guests see what sells.
  const popular = new Set(await popularUnitIds(db, today));
  for (const result of results) result.popular = popular.has(result.unit.id);
  results.sort((a, b) => Number(b.available) - Number(a.available) || a.total - b.total);
  const holidayNights = quoteStay({ baseRate: 1000, checkIn, checkOut, holidays }).breakdown.filter((night) => night.type === 'holiday');
  return { checkIn, checkOut, guests, results, holidayNights, holidaysDegraded: degraded };
}

/** Resolve whose booking this is: a guest books for themselves; staff book on behalf of a registered guest. */
async function resolveGuestId(db, user, guestId) {
  if (!isStaff(user)) return user.id;
  if (!guestId) throw badRequest('Choose the guest this booking is for.');
  const guest = await get(db, "SELECT id FROM users WHERE id = ? AND role = 'guest' AND is_active = 1", [guestId]);
  if (!guest) throw badRequest('That guest account does not exist or is deactivated.');
  return guest.id;
}

export async function createBooking(db, user, input, today = todayInManila()) {
  await expireStaleBookings(db);
  const guestId = await resolveGuestId(db, user, input.guestId);
  const quote = await getQuote(db, input, today);
  if (!quote.available) {
    const message = `${quote.unit.name} is already booked for some of those dates. Please choose other dates or another unit.`;
    throw conflict(message, { checkIn: 'Already booked on some of these dates.' });
  }

  const hold = holdsDates('x');
  const now = nowIso();

  // A reference collision is astronomically rare (31^4 codes per day),
  // but if it ever happens, the UNIQUE constraint rejects it and we simply
  // draw a new code instead of failing the guest's booking.
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const reference = bookingReference(input.checkIn);
    let result;
    try {
      result = await run(
        db,
        `INSERT INTO bookings (reference, unit_id, guest_id, check_in, check_out, nights, guests, total_amount,
                               down_payment, status, notes, created_by, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?
          WHERE NOT EXISTS (
                SELECT 1 FROM bookings x
                 WHERE x.unit_id = ? AND x.check_in < ? AND ? < x.check_out AND ${hold.sql})`,
        [
          reference,
          quote.unit.id,
          guestId,
          input.checkIn,
          input.checkOut,
          quote.nights,
          input.guests,
          quote.total,
          quote.downPayment,
          input.notes ?? '',
          user.id,
          now,
          now,
          quote.unit.id,
          input.checkOut,
          input.checkIn,
          ...hold.args,
        ],
      );
    } catch (error) {
      if (String(error.message).includes('bookings.reference') && attempt < 3) continue;
      throw error;
    }

    if (result.changes === 0) {
      throw conflict(`Someone booked ${quote.unit.name} for those dates a moment ago. Please choose other dates.`, {
        checkIn: 'Just booked by someone else. Choose other dates.',
      });
    }
    emitBookingEvent('booking.created', {
      db,
      actorId: user.id,
      bookingId: result.lastId,
      details: { reference, unit: quote.unit.code, checkIn: input.checkIn, checkOut: input.checkOut, total: quote.total },
    });
    return getBooking(db, user, result.lastId);
  }
  throw new Error('Could not generate a unique booking reference.');
}

export async function listBookings(db, user, { status, q, from, to, unitId, sort = 'stay', limit = 50, offset = 0 } = {}) {
  await expireStaleBookings(db);
  const where = [];
  const args = [];
  if (!isStaff(user)) {
    where.push('b.guest_id = ?');
    args.push(user.id);
  }
  if (status) {
    where.push('b.status = ?');
    args.push(status);
  }
  if (unitId) {
    where.push('b.unit_id = ?');
    args.push(unitId);
  }
  // Stays that touch the [from, to) window, the same overlap rule as availability.
  if (from) {
    where.push('b.check_out > ?');
    args.push(from);
  }
  if (to) {
    where.push('b.check_in < ?');
    args.push(to);
  }
  if (q) {
    where.push('(b.reference LIKE ? OR g.name LIKE ? OR g.email LIKE ? OR u.code LIKE ? OR u.name LIKE ?)');
    const like = `%${q}%`;
    args.push(like, like, like, like, like);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  // 'newest' puts the most recently made bookings on top (the front desk's list); 'stay' sorts by check-in date.
  const order = sort === 'newest' ? 'b.created_at DESC, b.id DESC' : 'b.check_in DESC, b.id DESC';
  const rows = await all(db, `${BOOKING_SELECT} ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`, [...args, limit, offset]);
  const { total } = await get(
    db,
    `SELECT COUNT(*) AS total FROM bookings b JOIN units u ON u.id = b.unit_id JOIN users g ON g.id = b.guest_id ${whereSql}`,
    args,
  );
  return { bookings: rows.map(toBookingDto), total };
}

/**
 * One booking. Guests asking for someone else's booking get 404, not 403,
 * so the API doesn't even confirm that the booking exists.
 */
export async function getBooking(db, user, id) {
  const row = await get(db, `${BOOKING_SELECT} WHERE b.id = ?`, [id]);
  if (!row || (!isStaff(user) && row.guest_id !== user.id)) throw notFound('Booking not found.');
  return toBookingDto(row);
}

export async function getBookingHistory(db, bookingId) {
  const rows = await all(
    db,
    `SELECT a.action, a.details, a.created_at AS at, u.name AS actor_name, u.role AS actor_role
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
      WHERE a.entity = 'booking' AND a.entity_id = ?
      ORDER BY a.created_at, a.id`,
    [bookingId],
  );
  return rows.map((row) => ({
    action: row.action,
    at: row.at,
    actor: row.actor_name ? `${row.actor_name} (${row.actor_role})` : 'System',
    details: JSON.parse(row.details),
  }));
}

/**
 * Edit a booking. Dates can change only while nothing has been paid,
 * because the price changes with the dates; after a payment, the clean
 * path is cancel-and-rebook so every peso stays traceable to one total.
 */
export async function updateBooking(db, user, id, input, today = todayInManila()) {
  const booking = await getBooking(db, user, id);
  if (isFinal(booking.status) || booking.status === 'checked_in') {
    throw conflict(`A booking that is "${booking.statusLabel}" can no longer be edited.`);
  }
  if (!isStaff(user) && booking.status !== 'pending') {
    throw conflict('Confirmed bookings can only be changed by the front desk. Please contact the resort.');
  }

  const checkIn = input.checkIn ?? booking.checkIn;
  const checkOut = input.checkOut ?? booking.checkOut;
  const guests = input.guests ?? booking.guests;
  const notes = input.notes ?? booking.notes;
  const datesChanged = checkIn !== booking.checkIn || checkOut !== booking.checkOut;

  if (guests > booking.unit.capacity) {
    const message = `${booking.unit.name} fits up to ${booking.unit.capacity} guests.`;
    throw badRequest(message, { guests: message });
  }

  if (!datesChanged) {
    await run(db, 'UPDATE bookings SET guests = ?, notes = ?, updated_at = ? WHERE id = ?', [guests, notes, nowIso(), id]);
  } else {
    if (booking.amountPaid > 0) {
      throw conflict("Dates can't be changed after a payment. Cancel this booking and make a new one, or ask the front desk.");
    }
    validateStayDates(checkIn, checkOut, today);
    const unit = await getUnit(db, booking.unit.id);
    const { holidays } = await getHolidayCalendar(yearsOfStay(checkIn, checkOut));
    const quote = quoteStay({ baseRate: unit.baseRate, checkIn, checkOut, holidays });
    const hold = holdsDates('x');

    // Same single-statement overlap guard as createBooking, ignoring this booking itself.
    const { changes } = await run(
      db,
      `UPDATE bookings
          SET check_in = ?, check_out = ?, nights = ?, guests = ?, total_amount = ?, down_payment = ?, notes = ?,
              updated_at = ?, created_at = CASE WHEN status = 'pending' THEN ? ELSE created_at END
        WHERE id = ? AND NOT EXISTS (
              SELECT 1 FROM bookings x
               WHERE x.unit_id = ? AND x.id <> ? AND x.check_in < ? AND ? < x.check_out AND ${hold.sql})`,
      [
        checkIn,
        checkOut,
        quote.nights,
        guests,
        quote.total,
        quote.downPayment,
        notes,
        nowIso(),
        nowIso(), // a re-dated unpaid booking gets a fresh 24-hour hold
        id,
        booking.unit.id,
        id,
        checkOut,
        checkIn,
        ...hold.args,
      ],
    );
    if (changes === 0) {
      throw conflict(`${booking.unit.name} is already booked for some of those dates.`, { checkIn: 'Already booked on some of these dates.' });
    }
  }

  emitBookingEvent('booking.updated', {
    db,
    actorId: user.id,
    bookingId: id,
    details: { from: { checkIn: booking.checkIn, checkOut: booking.checkOut, guests: booking.guests }, to: { checkIn, checkOut, guests } },
  });
  return getBooking(db, user, id);
}

const STATUS_TIMESTAMP = { checked_in: 'checked_in_at', checked_out: 'checked_out_at' };

export async function changeStatus(db, user, id, { status, reason }, today = todayInManila()) {
  const booking = await getBooking(db, user, id);
  assertCanTransition(booking, status, { role: user.role, today, amountPaid: booking.amountPaid });

  const timestampColumn = STATUS_TIMESTAMP[status];
  const now = nowIso();
  // "AND status = ?" makes this safe if two staff click at the same time:
  // only the first update matches; the second sees 0 rows changed.
  const { changes } = await run(
    db,
    `UPDATE bookings
        SET status = ?, updated_at = ?, cancel_reason = COALESCE(?, cancel_reason)
            ${timestampColumn ? `, ${timestampColumn} = ?` : ''}
      WHERE id = ? AND status = ?`,
    [status, now, status === 'cancelled' ? reason || 'Cancelled' : null, ...(timestampColumn ? [now] : []), id, booking.status],
  );
  if (changes === 0) {
    throw conflict('This booking was just updated by someone else. Refresh the page and try again.');
  }

  if (status === 'cancelled') {
    // An unpaid online checkout link for a cancelled booking must not be payable.
    await run(db, "UPDATE payments SET status = 'expired', updated_at = ? WHERE booking_id = ? AND status = 'pending'", [now, id]);
  }

  emitBookingEvent('booking.status_changed', {
    db,
    actorId: user.id,
    bookingId: id,
    details: { from: booking.status, to: status, reason: reason || undefined },
  });
  return getBooking(db, user, id);
}

/**
 * Delete a booking record. Only bookings with no money attached can be
 * deleted (a mistaken or abandoned request); anything with a payment is
 * part of the income records and must be cancelled instead.
 */
export async function deleteBooking(db, user, id) {
  const booking = await getBooking(db, user, id);
  if (user.role === 'staff') throw forbidden('Only the owner or the guest who made it can delete a booking.');
  if (booking.amountPaid > 0) {
    throw conflict("This booking has payments on record, so it can't be deleted. Cancel it instead.");
  }
  if (user.role === 'guest' && !['pending', 'cancelled', 'expired'].includes(booking.status)) {
    throw conflict('Only unpaid, cancelled or expired bookings can be deleted.');
  }
  await run(db, 'DELETE FROM bookings WHERE id = ?', [id]);
  emitBookingEvent('booking.deleted', { db, actorId: user.id, bookingId: id, details: { reference: booking.reference } });
}

/**
 * Called by the payment service after money arrives: a pending booking
 * whose down payment is now covered becomes confirmed automatically.
 */
export async function confirmIfDownPaymentCovered(db, bookingId, actorId = null) {
  const row = await get(db, `${BOOKING_SELECT} WHERE b.id = ?`, [bookingId]);
  if (!row || row.status !== 'pending' || Number(row.amount_paid) < row.down_payment) return false;

  const { changes } = await run(db, "UPDATE bookings SET status = 'confirmed', updated_at = ? WHERE id = ? AND status = 'pending'", [
    nowIso(),
    bookingId,
  ]);
  if (changes > 0) {
    emitBookingEvent('booking.status_changed', {
      db,
      actorId,
      bookingId,
      details: { from: 'pending', to: 'confirmed', reason: 'Down payment received' },
    });
  }
  return changes > 0;
}
