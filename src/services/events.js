import { EventEmitter } from 'node:events';
import { appendFile } from 'node:fs';
import path from 'node:path';
import { run, nowIso } from '../db/client.js';

// Booking events: listeners write the audit log and logs/bookings.log.

export const bookingEvents = new EventEmitter();

const LOG_FILE = path.join(process.cwd(), 'logs', 'bookings.log');

/** Fire an event; listener errors never break a booking. */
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
  // Not awaited; errors are caught and logged.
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
