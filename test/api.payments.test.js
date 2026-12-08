import { after, afterEach, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, DEMO, installOfflineFetch, startTestServer } from '../testing/testServer.js';
import { addDays, todayInManila } from '../src/utils/dates.js';

// Online payments. The two rules that matter most:
//   1. the amount charged comes from the database, never from the browser
//   2. a payment is marked paid only after the server hears it from the
//      provider itself, never because a browser says so

let server;
let guest;
let staff;
const day = (n) => addDays(todayInManila(), n);
let nextDay = 50; // past the sample data (which ends ~40 days out) and inside the 365-day booking window

async function newBooking(unitId = 2) {
  nextDay += 3;
  const result = await guest.post('/api/bookings', { unitId, checkIn: day(nextDay), checkOut: day(nextDay + 1), guests: 2 });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  return result.body.booking;
}

before(async () => {
  server = await startTestServer();
  guest = createClient(server.baseUrl);
  staff = createClient(server.baseUrl);
  await guest.login(...DEMO.guest);
  await staff.login(...DEMO.staff);
});
after(() => server.close());
afterEach(() => {
  delete process.env.XENDIT_SECRET_KEY;
  delete process.env.XENDIT_CALLBACK_TOKEN;
  installOfflineFetch();
});

describe('simulated mode (no Xendit keys)', () => {
  test('status endpoint says so plainly', async () => {
    const result = await guest.get('/api/payments/online/status');
    assert.deepEqual({ mode: result.body.mode, enabled: result.body.enabled }, { mode: 'simulated', enabled: true });
  });

  test('pay the down payment → the booking confirms itself', async () => {
    const booking = await newBooking();
    const checkout = await guest.post(`/api/bookings/${booking.id}/checkout`);
    assert.equal(checkout.status, 201);
    assert.equal(checkout.body.amount, booking.downPayment);
    assert.equal(checkout.body.kind, 'down_payment');

    const paid = await guest.post(`/api/payments/${checkout.body.paymentId}/simulate`, { outcome: 'paid' });
    assert.equal(paid.status, 200);
    assert.equal(paid.body.payment.status, 'paid');

    const after = await guest.get(`/api/bookings/${booking.id}`);
    assert.equal(after.body.booking.status, 'confirmed');
    assert.equal(after.body.booking.amountPaid, booking.downPayment);
  });

  test('a failed payment leaves the booking pending', async () => {
    const booking = await newBooking();
    const checkout = await guest.post(`/api/bookings/${booking.id}/checkout`);
    await guest.post(`/api/payments/${checkout.body.paymentId}/simulate`, { outcome: 'failed' });
    assert.equal((await guest.get(`/api/bookings/${booking.id}`)).body.booking.status, 'pending');
  });

  test('409: the same payment cannot be completed twice', async () => {
    const booking = await newBooking();
    const checkout = await guest.post(`/api/bookings/${booking.id}/checkout`);
    await guest.post(`/api/payments/${checkout.body.paymentId}/simulate`, { outcome: 'paid' });
    assert.equal((await guest.post(`/api/payments/${checkout.body.paymentId}/simulate`, { outcome: 'paid' })).status, 409);
  });

  test("404: a guest cannot start a payment on someone else's booking", async () => {
    const all = await staff.get('/api/bookings?status=pending&limit=200');
    const me = await guest.get('/api/auth/me');
    const theirs = all.body.bookings.find((booking) => booking.guest.id !== me.body.user.id);
    assert.equal((await guest.post(`/api/bookings/${theirs.id}/checkout`)).status, 404);
  });

  test('403: staff cannot use the guest checkout', async () => {
    const booking = await newBooking();
    assert.equal((await staff.post(`/api/bookings/${booking.id}/checkout`)).status, 403);
  });
});

describe('Xendit test mode (provider mocked)', () => {
  const XENDIT_ENV = { XENDIT_SECRET_KEY: 'xnd_development_test', XENDIT_CALLBACK_TOKEN: 'test-callback-token' };
  const invoices = new Map(); // what our fake Xendit "knows"

  function useFakeXendit() {
    Object.assign(process.env, XENDIT_ENV);
    installOfflineFetch(async (url, options) => {
      if (url === 'https://api.xendit.co/v2/invoices' && options.method === 'POST') {
        const body = JSON.parse(options.body);
        const id = `inv_${invoices.size + 1}`;
        invoices.set(id, { id, external_id: body.external_id, amount: body.amount, status: 'PENDING' });
        return Response.json({ id, invoice_url: `https://checkout-staging.xendit.co/web/${id}`, status: 'PENDING' });
      }
      const match = url.match(/\/v2\/invoices\/(.+)$/);
      if (match && invoices.has(match[1])) return Response.json(invoices.get(match[1]));
      return new Response('not found', { status: 404 });
    });
  }

  const webhook = (body, token) =>
    createClient(server.baseUrl).post('/api/payments/xendit/webhook', body, token ? { 'x-callback-token': token } : {});

  test('checkout creates an invoice for the down payment from our database', async () => {
    useFakeXendit();
    const booking = await newBooking(3);
    const checkout = await guest.post(`/api/bookings/${booking.id}/checkout`);
    assert.equal(checkout.status, 201);
    assert.equal(checkout.body.mode, 'test');
    assert.match(checkout.body.checkoutUrl, /^https:\/\/checkout-staging\.xendit\.co\/web\//);
    const invoiceId = checkout.body.checkoutUrl.split('/').pop();
    assert.equal(invoices.get(invoiceId).amount, booking.downPayment);
  });

  test('401: a webhook without the callback token is rejected and changes nothing', async () => {
    useFakeXendit();
    const booking = await newBooking(3);
    const checkout = await guest.post(`/api/bookings/${booking.id}/checkout`);
    const invoiceId = checkout.body.checkoutUrl.split('/').pop();
    const forged = await webhook({ id: invoiceId, status: 'PAID' }, 'wrong-token');
    assert.equal(forged.status, 401);
    assert.equal((await guest.get(`/api/bookings/${booking.id}`)).body.booking.status, 'pending');
  });

  test('a webhook that SAYS paid is not believed until Xendit confirms it', async () => {
    useFakeXendit();
    const booking = await newBooking(3);
    const checkout = await guest.post(`/api/bookings/${booking.id}/checkout`);
    const invoiceId = checkout.body.checkoutUrl.split('/').pop();

    // Valid token, but Xendit itself still says PENDING.
    await webhook({ id: invoiceId, status: 'PAID' }, XENDIT_ENV.XENDIT_CALLBACK_TOKEN);
    assert.equal((await guest.get(`/api/bookings/${booking.id}`)).body.booking.status, 'pending');

    // Now the guest really pays: Xendit's own record says PAID.
    invoices.get(invoiceId).status = 'PAID';
    invoices.get(invoiceId).payment_channel = 'GCASH';
    const result = await webhook({ id: invoiceId, status: 'PAID' }, XENDIT_ENV.XENDIT_CALLBACK_TOKEN);
    assert.equal(result.status, 200);
    const after = await guest.get(`/api/bookings/${booking.id}`);
    assert.equal(after.body.booking.status, 'confirmed');
    assert.equal(after.body.payments[0].channel, 'GCASH');

    // Xendit retries webhooks; a repeat must not double-count the money.
    await webhook({ id: invoiceId, status: 'PAID' }, XENDIT_ENV.XENDIT_CALLBACK_TOKEN);
    assert.equal((await guest.get(`/api/bookings/${booking.id}`)).body.booking.amountPaid, booking.downPayment);
  });

  test('returning from checkout re-checks with Xendit (works without a webhook, e.g. on localhost)', async () => {
    useFakeXendit();
    const booking = await newBooking(3);
    const checkout = await guest.post(`/api/bookings/${booking.id}/checkout`);
    const invoiceId = checkout.body.checkoutUrl.split('/').pop();
    invoices.get(invoiceId).status = 'SETTLED';
    const synced = await guest.post(`/api/payments/${checkout.body.paymentId}/sync`);
    assert.equal(synced.body.payment.status, 'paid');
  });

  test('an unknown invoice is acknowledged but ignored (the Xendit account may serve other apps)', async () => {
    useFakeXendit();
    const result = await webhook({ id: 'inv_from_another_app' }, XENDIT_ENV.XENDIT_CALLBACK_TOKEN);
    assert.equal(result.status, 200);
    assert.equal(result.body.ignored, 'unknown invoice');
  });

  test('404: the simulated checkout is switched off while real test keys are set', async () => {
    useFakeXendit();
    const booking = await newBooking(3);
    const checkout = await guest.post(`/api/bookings/${booking.id}/checkout`);
    assert.equal((await guest.post(`/api/payments/${checkout.body.paymentId}/simulate`, { outcome: 'paid' })).status, 404);
  });

  test('502: Xendit being down gives a friendly error, and the booking is unchanged', async () => {
    Object.assign(process.env, XENDIT_ENV);
    installOfflineFetch(async () => new Response('upstream error', { status: 503 }));
    const booking = await newBooking(3);
    const originalError = console.error;
    console.error = () => {};
    try {
      const checkout = await guest.post(`/api/bookings/${booking.id}/checkout`);
      assert.equal(checkout.status, 502);
      assert.match(checkout.body.error, /payment provider/);
    } finally {
      console.error = originalError;
    }
    assert.equal((await guest.get(`/api/bookings/${booking.id}`)).body.booking.status, 'pending');
  });
});

describe('reports (owner)', () => {
  test('summary: occupancy and income for this month', async () => {
    const owner = createClient(server.baseUrl);
    await owner.login(...DEMO.owner);
    const result = await owner.get('/api/reports/summary');
    assert.equal(result.status, 200);
    assert.ok(result.body.occupancy.rate >= 0 && result.body.occupancy.rate <= 100);
    assert.ok(result.body.income.total > 0);
    assert.equal(result.body.occupancy.byNight.length, result.body.range.nights);
  });

  test('400: an end date before the start date', async () => {
    const owner = createClient(server.baseUrl);
    await owner.login(...DEMO.owner);
    assert.equal((await owner.get('/api/reports/summary?from=2026-12-10&to=2026-12-01')).status, 400);
  });

  test('CSV export downloads a file with a header row', async () => {
    const owner = createClient(server.baseUrl);
    await owner.login(...DEMO.owner);
    const result = await owner.get(`/api/reports/bookings.csv?from=${day(-40)}&to=${day(40)}`);
    assert.equal(result.status, 200);
    assert.match(result.headers.get('content-disposition'), /attachment; filename="?bookings_/);
    assert.match(result.body, /"Reference","Status","Unit"/);
  });

  test('today board for the front desk', async () => {
    const result = await staff.get('/api/reports/today');
    assert.equal(result.status, 200);
    assert.ok(result.body.inHouse.length >= 3); // the sample data always has guests in-house
  });

  test('today board: a day-use cottage checks out on its last day, a room on its check-out date', async () => {
    const { departures } = (await staff.get('/api/reports/today')).body;
    // The sample data always has a cottage on the last of two beach days, and a room leaving today.
    assert.ok(departures.some((booking) => booking.unit.kind === 'cottage' && booking.checkOut === day(1)));
    assert.ok(departures.some((booking) => booking.unit.kind === 'room' && booking.checkOut === day(0)));
    // A cottage whose last day is today leaves at 5 PM; a room whose check-out is tomorrow stays the night.
    for (const booking of departures) {
      assert.ok(booking.checkOut <= (booking.unit.kind === 'cottage' ? day(1) : day(0)), booking.reference);
    }
  });
});
