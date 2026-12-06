import {
  changeStatus,
  createBooking,
  deleteBooking,
  getBooking,
  getBookingHistory,
  listBookings,
  updateBooking,
} from '../services/bookingService.js';
import { listPaymentsForBooking } from '../services/paymentService.js';

export async function list(req, res) {
  res.json(await listBookings(req.db, req.user, req.valid.query));
}

/** One booking with its payments and history, everything the booking page shows. */
export async function show(req, res) {
  const { id } = req.valid.params;
  const booking = await getBooking(req.db, req.user, id);
  const [payments, history] = await Promise.all([listPaymentsForBooking(req.db, req.user, id), getBookingHistory(req.db, id)]);
  res.json({ booking, payments, history });
}

export async function create(req, res) {
  const booking = await createBooking(req.db, req.user, req.valid.body);
  res.status(201).location(`/api/bookings/${booking.id}`).json({ booking });
}

export async function update(req, res) {
  res.json({ booking: await updateBooking(req.db, req.user, req.valid.params.id, req.valid.body) });
}

export async function setStatus(req, res) {
  res.json({ booking: await changeStatus(req.db, req.user, req.valid.params.id, req.valid.body) });
}

export async function remove(req, res) {
  await deleteBooking(req.db, req.user, req.valid.params.id);
  res.status(204).end();
}
