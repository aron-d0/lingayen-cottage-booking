import { Router } from 'express';
import * as bookings from '../controllers/bookingsController.js';
import * as payments from '../controllers/paymentsController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { idParam, validate } from '../middleware/validate.js';
import { BOOKING_STATUSES } from '../services/bookingRules.js';
import { PAYMENT_METHODS } from '../services/paymentService.js';

// Every booking route needs a logged-in user. Guests are limited to their
// own bookings inside the service (they get 404 for anyone else's).
const router = Router();
router.use(requireAuth);

router.get(
  '/',
  validate({
    query: {
      status: { type: 'enum', values: BOOKING_STATUSES, label: 'Status' },
      q: { type: 'string', max: 80, label: 'Search' },
      from: { type: 'date', label: 'From' },
      to: { type: 'date', label: 'To' },
      unitId: { type: 'int', min: 1, label: 'Unit' },
      sort: { type: 'enum', values: ['stay', 'newest'], label: 'Sort' },
      limit: { type: 'int', min: 1, max: 200, label: 'Limit' },
      offset: { type: 'int', min: 0, label: 'Offset' },
    },
  }),
  bookings.list,
);

router.get('/:id', validate({ params: idParam }), bookings.show);

router.post(
  '/',
  validate({
    body: {
      unitId: { type: 'int', required: true, min: 1, label: 'Unit' },
      checkIn: { type: 'date', required: true, label: 'Check-in' },
      checkOut: { type: 'date', required: true, label: 'Check-out' },
      guests: { type: 'int', required: true, min: 1, label: 'Number of guests' }, // checked against the unit's capacity
      notes: { type: 'string', max: 500, label: 'Notes' },
      guestId: { type: 'int', min: 1, label: 'Guest' }, // staff booking on a guest's behalf
      // Deliberately NOT accepted: totalAmount, downPayment, status. The server decides those.
    },
  }),
  bookings.create,
);

router.put(
  '/:id',
  validate({
    params: idParam,
    body: {
      checkIn: { type: 'date', label: 'Check-in' },
      checkOut: { type: 'date', label: 'Check-out' },
      guests: { type: 'int', min: 1, label: 'Number of guests' },
      notes: { type: 'string', max: 500, label: 'Notes' },
    },
  }),
  bookings.update,
);

router.patch(
  '/:id/status',
  validate({
    params: idParam,
    body: {
      status: { type: 'enum', required: true, values: BOOKING_STATUSES, label: 'Status' },
      reason: { type: 'string', max: 200, label: 'Reason' },
    },
  }),
  bookings.setStatus,
);

router.delete('/:id', validate({ params: idParam }), bookings.remove);

// Payments belonging to one booking.
router.get('/:id/payments', validate({ params: idParam }), payments.listForBooking);

router.post(
  '/:id/payments',
  requireRole('staff', 'owner'),
  validate({
    params: idParam,
    body: {
      amount: { type: 'int', required: true, min: 1, max: 1000000, label: 'Amount' },
      method: { type: 'enum', required: true, values: PAYMENT_METHODS, label: 'Payment method' },
      referenceNo: { type: 'string', max: 40, label: 'Reference number' },
    },
  }),
  payments.recordDesk,
);

router.post('/:id/checkout', requireRole('guest'), validate({ params: idParam }), payments.startOnline);

export default router;
