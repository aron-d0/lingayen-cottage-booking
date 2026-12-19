import { badRequest, conflict, forbidden } from '../utils/httpError.js';
import { formatPeso } from '../utils/money.js';

// Booking status workflow. Every status change goes through assertCanTransition().

export const BOOKING_STATUSES = ['pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show', 'expired'];

export const TRANSITIONS = Object.freeze({
  pending: ['confirmed', 'cancelled', 'expired'],
  confirmed: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['checked_out'],
  checked_out: [],
  cancelled: [],
  no_show: [],
  expired: [],
});

/** Statuses that hold the cottage's dates. A cancelled or expired booking frees them. */
export const DATE_HOLDING_STATUSES = ['pending', 'confirmed', 'checked_in'];

/** Statuses counted as real stays in occupancy and income reports. */
export const STAY_STATUSES = ['confirmed', 'checked_in', 'checked_out'];

/** How long an unpaid booking holds its dates. */
export const UNPAID_HOLD_HOURS = 24;

/** Which statuses each role may set by hand. */
const ROLE_TARGETS = Object.freeze({
  guest: ['cancelled'],
  staff: ['confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show'],
  owner: ['confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show'],
});

export const STATUS_LABELS = Object.freeze({
  pending: 'Awaiting down payment',
  confirmed: 'Confirmed',
  checked_in: 'Checked in',
  checked_out: 'Checked out',
  cancelled: 'Cancelled',
  no_show: 'No-show',
  expired: 'Expired (unpaid)',
});

export const canTransition = (from, to) => (TRANSITIONS[from] ?? []).includes(to);

export const isFinal = (status) => (TRANSITIONS[status] ?? []).length === 0;

/** Throws an HttpError if the booking can't move to `to`. */
export function assertCanTransition(booking, to, { role, today, amountPaid }) {
  if (!BOOKING_STATUSES.includes(to)) {
    throw badRequest(`"${to}" is not a booking status.`);
  }
  if (!(ROLE_TARGETS[role] ?? []).includes(to)) {
    throw forbidden(role === 'guest' ? 'Guests can only cancel their own bookings.' : 'Your role cannot set that status.');
  }
  if (booking.status === to) {
    throw conflict(`This booking is already ${STATUS_LABELS[to].toLowerCase()}.`);
  }
  if (!canTransition(booking.status, to)) {
    throw conflict(`A booking that is "${STATUS_LABELS[booking.status]}" can't be changed to "${STATUS_LABELS[to]}".`);
  }

  switch (to) {
    case 'confirmed':
      if (amountPaid < booking.downPayment) {
        throw conflict(`Record the ${formatPeso(booking.downPayment - amountPaid)} still due on the down payment before confirming.`);
      }
      break;
    case 'checked_in':
      if (today < booking.checkIn) throw conflict(`Check-in opens on ${booking.checkIn}.`);
      if (today >= booking.checkOut) throw conflict('This stay has already ended; mark it as a no-show instead.');
      break;
    case 'checked_out':
      if (amountPaid < booking.totalAmount) {
        throw conflict(`Collect the remaining balance of ${formatPeso(booking.totalAmount - amountPaid)} before check-out.`);
      }
      break;
    case 'no_show':
      if (today < booking.checkIn) throw conflict('A guest can only be marked as a no-show on or after the check-in date.');
      break;
    case 'cancelled':
      // Guests can cancel up to the day before arrival.
      if (role === 'guest' && today >= booking.checkIn) {
        throw conflict('Same-day cancellations are handled at the front desk. Please call the resort.');
      }
      break;
    default:
      break;
  }
}
