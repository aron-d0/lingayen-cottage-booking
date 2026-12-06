import {
  completeSimulatedPayment,
  getPaymentForCheckout,
  handleXenditWebhook,
  listPayments,
  listPaymentsForBooking,
  paymentMode,
  recordDeskPayment,
  startOnlinePayment,
  syncOnlinePayment,
} from '../services/paymentService.js';

export function status(req, res) {
  const mode = paymentMode();
  res.json({
    enabled: true,
    mode,
    provider: mode === 'test' ? 'Xendit' : 'Simulated checkout',
    message:
      mode === 'test'
        ? 'Test mode: Xendit sandbox. No real money moves.'
        : 'Simulated mode: no payment provider keys are set, so a stand-in checkout is used. No money moves.',
  });
}

export async function list(req, res) {
  res.json({ payments: await listPayments(req.db, req.valid.query) });
}

export async function listForBooking(req, res) {
  res.json({ payments: await listPaymentsForBooking(req.db, req.user, req.valid.params.id) });
}

export async function recordDesk(req, res) {
  res.status(201).json({ payment: await recordDeskPayment(req.db, req.user, req.valid.params.id, req.valid.body) });
}

export async function startOnline(req, res) {
  res.status(201).json(await startOnlinePayment(req.db, req.user, req.valid.params.id));
}

export async function checkoutInfo(req, res) {
  res.json(await getPaymentForCheckout(req.db, req.user, req.valid.params.id));
}

export async function sync(req, res) {
  res.json({ payment: await syncOnlinePayment(req.db, req.user, req.valid.params.id) });
}

export async function completeSimulated(req, res) {
  res.json({ payment: await completeSimulatedPayment(req.db, req.user, req.valid.params.id, req.valid.body.outcome) });
}

/** Xendit calls this; there is no logged-in user, so the callback token is the authentication. */
export async function xenditWebhook(req, res) {
  const result = await handleXenditWebhook(req.db, { callbackToken: req.get('x-callback-token'), body: req.body });
  res.json(result);
}
