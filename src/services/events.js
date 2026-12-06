import { EventEmitter } from 'node:events';
import { appendFile } from 'node:fs';
import path from 'node:path';
import { run, nowIso } from '../db/client.js';

// Booking events. Services announce what happened ("booking.created",
// "booking.status_changed", "payment.received") and listeners react, so
// the booking code doesn't need to know about logging or auditing at all.
//
// Two listeners are attached below:
//   1. writes an audit_logs row (who did what, when): shown on the booking page
//   2. appends a line to logs/bookings.log with fs.appendFile and a
//      CALLBACK: the classic Node.js error-first callback style,
//      (err) => { ... }, rather than a Promise

export const bookingEvents = new EventEmitter();

const LOG_FILE = path.join(process.cwd(), 'logs', 'bookings.log');

/** Fire an event. Listeners run after the response logic, and a listener failure never breaks a booking. */
export function emitBookingEvent(name, payload) {
  bookingEvents.emit(name, { name, at: nowIso(), ...payload });
}

bookingEvents.on('booking.created', recordAudit);
bookingEvents.on('booking.updated', recordAudit);
bookingEvents.on('booking.status_changed', recordAudit);
bookingEvents.on('booking.deleted', recordAudit);
bookingEvents.on('payment.received', recordAudit);

function recordAudit({ db, name, at, actorId = null, bookingId, details = {} }) {
  if (!db) return;
  // Not awaited: the guest shouldn't wait on bookkeeping. Errors are
  // caught and logged so a failed audit insert can't crash the server.
  run(db, 'INSERT INTO audit_logs (actor_id, action, entity, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
    actorId,
    name,
    'booking',
    bookingId,
    JSON.stringify(details),
    at,
  ]).catch((error) => console.error(`[audit] could not record ${name}: ${error.message}`));
}

bookingEvents.on('booking.status_changed', ({ at, bookingId, actorId, details }) => {
  if (process.env.NODE_ENV === 'test') return;
  const line = `${at} booking=${bookingId} ${details.from} -> ${details.to} by=${actorId ?? 'system'}\n`;
  appendFile(LOG_FILE, line, (error) => {
    if (error) console.error(`[bookings.log] write failed: ${error.message}`);
  });
});
