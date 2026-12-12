import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { all, get, run, nowIso } from '../db/client.js';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../utils/httpError.js';
import { formatPeso } from '../utils/money.js';
import { confirmIfDownPaymentCovered, getBooking } from './bookingService.js';
import { emitBookingEvent } from './events.js';
import { createInvoice, getInvoice, isValidCallbackToken, isXenditEnabled } from './xendit.js';

// Payments, two ways:
//   • at the front desk: staff record cash, GCash or bank transfer
//     received in person (recordDeskPayment)
//   • online: the guest pays the down payment or balance on Xendit's
//     hosted checkout (startOnlinePayment)
//
// An online payment is NEVER marked paid because the browser came back
// to a "success" URL (anyone can type that URL). It is marked paid only
// after the server asks Xendit itself and Xendit says the invoice is PAID,
// either from the webhook or from the return-page check below.
//
// Without Xendit keys (e.g. on a teammate's laptop), online payment runs
// in SIMULATED mode: a local stand-in checkout page that goes through the
// exact same markPaymentPaid() path, clearly labelled as simulated.

export const PAYMENT_METHODS = ['cash', 'gcash', 'bank_transfer'];

export const paymentMode = () => (isXenditEnabled() ? 'test' : 'simulated');

export function toPaymentDto(row) {
  return {
    id: row.id,
    bookingId: row.booking_id,
    kind: row.kind,
    method: row.method,
    amount: row.amount,
    status: row.status,
    referenceNo: row.reference_no,
    provider: row.provider,
    providerInvoiceId: row.provider_invoice_id,
    checkoutUrl: row.status === 'pending' ? row.checkout_url : null,
    channel: row.channel,
    recordedBy: row.recorded_by_name ?? null,
    paidAt: row.paid_at,
    createdAt: row.created_at,
    bookingReference: row.booking_reference ?? undefined,
  };
}

const PAYMENT_SELECT = `
  SELECT p.*, u.name AS recorded_by_name, b.reference AS booking_reference
    FROM payments p
    LEFT JOIN users u ON u.id = p.recorded_by
    JOIN bookings b ON b.id = p.booking_id`;

const newReferenceNo = (prefix) => `${prefix}-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;

export async function listPaymentsForBooking(db, user, bookingId) {
  await getBooking(db, user, bookingId); // ownership check: guests only see their own
  const rows = await all(db, `${PAYMENT_SELECT} WHERE p.booking_id = ? ORDER BY p.created_at DESC, p.id DESC`, [bookingId]);
  return rows.map(toPaymentDto);
}

export async function listPayments(db, { status, method, from, to, limit = 50, offset = 0 }) {
  const where = [];
  const args = [];
  if (status) {
    where.push('p.status = ?');
    args.push(status);
  }
  if (method) {
    where.push('p.method = ?');
    args.push(method);
  }
  if (from) {
    where.push('substr(p.created_at, 1, 10) >= ?');
    args.push(from);
  }
  if (to) {
    where.push('substr(p.created_at, 1, 10) <= ?');
    args.push(to);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await all(db, `${PAYMENT_SELECT} ${whereSql} ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`, [...args, limit, offset]);
  return rows.map(toPaymentDto);
}

/** Which payment a booking is ready for right now, and how much. */
function amountDueNow(booking) {
  if (booking.status === 'pending') {
    return { kind: 'down_payment', amount: booking.downPaymentDue };
  }
  if (booking.status === 'confirmed' || booking.status === 'checked_in') {
    return { kind: 'balance', amount: booking.balance };
  }
  throw conflict(`A booking that is "${booking.statusLabel}" can't take payments.`);
}

/** Staff record money received in person. */
export async function recordDeskPayment(db, staff, bookingId, { amount, method, referenceNo }) {
  const booking = await getBooking(db, staff, bookingId);
  const { kind } = amountDueNow(booking);
  if (amount > booking.balance) {
    const message = `That's more than the ${formatPeso(booking.balance)} still owed on this booking.`;
    throw badRequest(message, { amount: message });
  }

  const now = nowIso();
  const { lastId } = await run(
    db,
    `INSERT INTO payments (booking_id, kind, method, amount, status, reference_no, provider, recorded_by, paid_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'paid', ?, 'front_desk', ?, ?, ?, ?)`,
    [bookingId, kind, method, amount, referenceNo || newReferenceNo('OR'), staff.id, now, now, now],
  );
  emitBookingEvent('payment.received', {
    db,
    actorId: staff.id,
    bookingId,
    details: { amount, method, kind, paymentId: lastId },
  });
  await confirmIfDownPaymentCovered(db, bookingId, staff.id);
  return toPaymentDto(await get(db, `${PAYMENT_SELECT} WHERE p.id = ?`, [lastId]));
}

/**
 * Start an online payment for the amount due now. The amount is read from
 * the database (never from the request), so a guest can't pay ₱1 for a
 * ₱6,000 stay by editing the request in their browser.
 */
export async function startOnlinePayment(db, guest, bookingId) {
  const booking = await getBooking(db, guest, bookingId);
  if (booking.guest.id !== guest.id) throw forbidden('Only the guest who made this booking can pay for it online.');
  const { kind, amount } = amountDueNow(booking);
  if (amount <= 0) throw conflict('Nothing is due on this booking right now.');

  const now = nowIso();
  // Any earlier unpaid checkout link is replaced by this one.
  await run(db, "UPDATE payments SET status = 'expired', updated_at = ? WHERE booking_id = ? AND status = 'pending'", [now, bookingId]);

  const mode = paymentMode();
  const referenceNo = newReferenceNo('PAY');
  const { lastId: paymentId } = await run(
    db,
    `INSERT INTO payments (booking_id, kind, method, amount, status, reference_no, provider, created_at, updated_at)
     VALUES (?, ?, 'online', ?, 'pending', ?, ?, ?, ?)`,
    [bookingId, kind, amount, referenceNo, mode === 'test' ? 'xendit' : 'simulated', now, now],
  );

  let checkoutUrl;
  let invoiceId = null;
  if (mode === 'test') {
    const returnUrl = `${config.appUrl}/booking?id=${bookingId}&payment=${paymentId}`;
    try {
      const invoice = await createInvoice({
        externalId: referenceNo,
        amount,
        description: `Baybay ${booking.reference}: ${kind === 'down_payment' ? 'down payment' : 'balance'} for ${booking.unit.name} (TEST MODE)`,
        payerEmail: booking.guest.email,
        successUrl: returnUrl,
        failureUrl: `${returnUrl}&failed=1`,
      });
      checkoutUrl = invoice.invoiceUrl;
      invoiceId = invoice.id;
    } catch (error) {
      await run(db, "UPDATE payments SET status = 'failed', updated_at = ? WHERE id = ?", [nowIso(), paymentId]);
      throw error;
    }
  } else {
    checkoutUrl = `/pay/simulated?payment=${paymentId}`;
  }

  await run(db, 'UPDATE payments SET checkout_url = ?, provider_invoice_id = ?, updated_at = ? WHERE id = ?', [
    checkoutUrl,
    invoiceId,
    nowIso(),
    paymentId,
  ]);
  return { paymentId, amount, kind, mode, checkoutUrl };
}

/**
 * Mark a pending payment paid, exactly once. "AND status = 'pending'"
 * makes this idempotent: Xendit may deliver the same webhook several
 * times, and the return-page check may race it; only the first one counts.
 */
async function markPaymentPaid(db, payment, { channel, paidAt }) {
  const { changes } = await run(
    db,
    "UPDATE payments SET status = 'paid', channel = ?, paid_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'",
    [channel ?? null, paidAt ?? nowIso(), nowIso(), payment.id],
  );
  if (changes === 0) return false;

  emitBookingEvent('payment.received', {
    db,
    actorId: null,
    bookingId: payment.booking_id,
    details: { amount: payment.amount, method: 'online', channel, kind: payment.kind, paymentId: payment.id },
  });
  await confirmIfDownPaymentCovered(db, payment.booking_id);
  return true;
}

/** Bring one payment in line with what Xendit says about its invoice. */
async function reconcileWithXendit(db, payment) {
  const invoice = await getInvoice(payment.provider_invoice_id);
  if ((invoice.status === 'PAID' || invoice.status === 'SETTLED') && invoice.amount === payment.amount) {
    await markPaymentPaid(db, payment, { channel: invoice.channel, paidAt: invoice.paidAt });
  } else if (invoice.status === 'EXPIRED') {
    await run(db, "UPDATE payments SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'pending'", [nowIso(), payment.id]);
  }
  return invoice.status;
}

/**
 * POST /api/payments/xendit/webhook. Steps:
 *   1. reject anything without the correct x-callback-token (401)
 *   2. find our payment by invoice id; unknown invoices are acknowledged
 *      and ignored (one Xendit account can serve several apps)
 *   3. don't trust the webhook body's status: ask Xendit for the invoice
 *      and act on that answer
 */
export async function handleXenditWebhook(db, { callbackToken, body }) {
  if (!isValidCallbackToken(callbackToken)) {
    throw new HttpError(401, 'Invalid callback token.');
  }
  const payment = await get(db, 'SELECT * FROM payments WHERE provider_invoice_id = ?', [body?.id ?? '']);
  if (!payment) return { received: true, ignored: 'unknown invoice' };

  const status = await reconcileWithXendit(db, payment);
  return { received: true, status };
}

/**
 * When the guest lands back on our site after paying, the page asks us to
 * re-check the payment. That works even on localhost, where Xendit's
 * webhook can't reach us. Same rule: we ask Xendit, we don't trust the URL.
 */
export async function syncOnlinePayment(db, user, paymentId) {
  const payment = await get(db, 'SELECT * FROM payments WHERE id = ?', [paymentId]);
  if (!payment) throw notFound('Payment not found.');
  await getBooking(db, user, payment.booking_id); // ownership check

  if (payment.status === 'pending' && payment.provider === 'xendit' && isXenditEnabled()) {
    await reconcileWithXendit(db, payment);
  }
  return toPaymentDto(await get(db, `${PAYMENT_SELECT} WHERE p.id = ?`, [paymentId]));
}

/** The simulated checkout's "Pay" / "Fail" buttons. Refused whenever real test-mode keys are configured. */
export async function completeSimulatedPayment(db, user, paymentId, outcome) {
  if (paymentMode() !== 'simulated') throw notFound('Simulated payments are switched off while Xendit is configured.');
  const payment = await get(db, "SELECT * FROM payments WHERE id = ? AND provider = 'simulated'", [paymentId]);
  if (!payment) throw notFound('Payment not found.');
  const booking = await getBooking(db, user, payment.booking_id);
  if (booking.guest.id !== user.id) throw forbidden('Only the guest who made this booking can pay for it.');
  if (payment.status !== 'pending') throw conflict(`This payment is already ${payment.status}.`);

  if (outcome === 'paid') {
    await markPaymentPaid(db, payment, { channel: 'GCASH' }); // provider = 'simulated' already marks it as not real
  } else {
    await run(db, "UPDATE payments SET status = 'failed', updated_at = ? WHERE id = ?", [nowIso(), payment.id]);
  }
  return toPaymentDto(await get(db, `${PAYMENT_SELECT} WHERE p.id = ?`, [paymentId]));
}

export async function getPaymentForCheckout(db, user, paymentId) {
  const payment = await get(db, `${PAYMENT_SELECT} WHERE p.id = ?`, [paymentId]);
  if (!payment) throw notFound('Payment not found.');
  const booking = await getBooking(db, user, payment.booking_id);
  return { payment: toPaymentDto(payment), booking };
}
