import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, DEMO, startTestServer } from '../testing/testServer.js';
import { addDays, todayInManila } from '../src/utils/dates.js';
import { run } from '../src/db/client.js';

// Bookings end to end through real HTTP: create, read, edit, status
// changes, delete, and the double-booking guard. Dates are relative to
// today, far beyond the sample data, so these tests never expire.

let server;
let guest;
let staff;
let owner;
const today = todayInManila();
const day = (n) => addDays(today, n);

before(async () => {
  server = await startTestServer();
  guest = createClient(server.baseUrl);
  staff = createClient(server.baseUrl);
  owner = createClient(server.baseUrl);
  await guest.login(...DEMO.guest);
  await staff.login(...DEMO.staff);
  await owner.login(...DEMO.owner);
});
after(() => server.close());

const ROOM = 15; // R-01 Seaview Double 1, capacity 2

describe('GET /api/units and quotes (public)', () => {
  test('200: lists active units without logging in', async () => {
    const result = await createClient(server.baseUrl).get('/api/units?kind=cottage');
    assert.equal(result.status, 200);
    assert.ok(result.body.units.length >= 14);
    assert.ok(result.body.units.every((unit) => unit.kind === 'cottage'));
  });

  test('404: an unknown unit', async () => {
    assert.equal((await createClient(server.baseUrl).get('/api/units/9999')).status, 404);
  });

  test('200: a quote prices each night and works even when the holiday API is offline', async () => {
    const result = await createClient(server.baseUrl).get(`/api/units/quote?unitId=${ROOM}&checkIn=${day(200)}&checkOut=${day(203)}&guests=2`);
    assert.equal(result.status, 200);
    assert.equal(result.body.quote.nights, 3);
    assert.equal(result.body.quote.breakdown.length, 3);
    assert.equal(result.body.quote.holidaysDegraded, true); // tests run offline, so the fixed-date fallback was used
  });

  test('200: search lists units that fit the group, available ones first', async () => {
    const result = await createClient(server.baseUrl).get(`/api/units/search?checkIn=${day(200)}&checkOut=${day(202)}&guests=8`);
    assert.equal(result.status, 200);
    assert.ok(result.body.results.length > 0);
    assert.ok(result.body.results.every((entry) => entry.unit.capacity >= 8));
    assert.equal(result.body.results[0].available, true);
  });

  test('400: search with check-out before check-in', async () => {
    const result = await createClient(server.baseUrl).get(`/api/units/search?checkIn=${day(202)}&checkOut=${day(200)}&guests=2`);
    assert.equal(result.status, 400);
  });

  test('400: a quote for more guests than the room holds', async () => {
    const result = await createClient(server.baseUrl).get(`/api/units/quote?unitId=${ROOM}&checkIn=${day(200)}&checkOut=${day(201)}&guests=3`);
    assert.equal(result.status, 400);
    assert.match(result.body.error, /fits up to 2 guests/);
  });
});

describe('POST /api/bookings', () => {
  test('201: a guest books a room; the price comes from the server, not the request', async () => {
    const result = await guest.post('/api/bookings', {
      unitId: ROOM,
      checkIn: day(210),
      checkOut: day(212),
      guests: 2,
      notes: 'Anniversary trip',
      totalAmount: 1, // ignored
      status: 'confirmed', // ignored
    });
    assert.equal(result.status, 201);
    assert.equal(result.headers.get('location'), `/api/bookings/${result.body.booking.id}`);
    assert.equal(result.body.booking.status, 'pending');
    assert.ok(result.body.booking.totalAmount >= 5600); // 2 nights × ₱2,800, plus any holiday rate
    assert.equal(result.body.booking.downPayment, Math.round(result.body.booking.totalAmount * 0.3));
  });

  test('409: the same room cannot be booked for overlapping nights', async () => {
    const result = await guest.post('/api/bookings', { unitId: ROOM, checkIn: day(211), checkOut: day(213), guests: 1 });
    assert.equal(result.status, 409);
    assert.match(result.body.error, /already booked/);
    assert.match(result.body.fields.checkIn, /Already booked/); // shown under the Check-in field
  });

  test('201: back-to-back stays are fine (check-out day is free for the next guest)', async () => {
    const result = await guest.post('/api/bookings', { unitId: ROOM, checkIn: day(212), checkOut: day(213), guests: 1 });
    assert.equal(result.status, 201);
  });

  test('two guests booking the same weekend at the same instant: exactly one wins', async () => {
    const other = createClient(server.baseUrl);
    await other.post('/api/auth/register', { name: 'Race Tester', email: 'race@example.com', phone: '09175550199', password: 'lingayen2026' });
    const body = { unitId: ROOM, checkIn: day(220), checkOut: day(222), guests: 2 };
    const results = await Promise.all([guest.post('/api/bookings', body), other.post('/api/bookings', body)]);
    assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
  });

  test('400: check-out before check-in', async () => {
    const result = await guest.post('/api/bookings', { unitId: ROOM, checkIn: day(230), checkOut: day(229), guests: 1 });
    assert.equal(result.status, 400);
    assert.equal(result.body.error, 'Check-out must be at least one day after check-in.');
  });

  test('400: a date in the past', async () => {
    const result = await guest.post('/api/bookings', { unitId: ROOM, checkIn: day(-3), checkOut: day(-1), guests: 1 });
    assert.equal(result.status, 400);
    assert.match(result.body.error, /past/);
  });

  test('400: missing fields are each named', async () => {
    const result = await guest.post('/api/bookings', {});
    assert.equal(result.status, 400);
    assert.deepEqual(Object.keys(result.body.fields).sort(), ['checkIn', 'checkOut', 'guests', 'unitId']);
  });

  test('404: booking a unit that does not exist', async () => {
    const result = await guest.post('/api/bookings', { unitId: 9999, checkIn: day(240), checkOut: day(241), guests: 1 });
    assert.equal(result.status, 404);
  });

  test('201: staff can book on behalf of a registered guest (phone or walk-in reservation)', async () => {
    const me = await guest.get('/api/auth/me');
    const result = await staff.post('/api/bookings', { unitId: 1, checkIn: day(250), checkOut: day(251), guests: 4, guestId: me.body.user.id });
    assert.equal(result.status, 201);
    assert.equal(result.body.booking.guest.id, me.body.user.id);
  });
});

describe('GET /api/bookings', () => {
  test('a guest sees only their own bookings', async () => {
    const me = await guest.get('/api/auth/me');
    const result = await guest.get('/api/bookings?limit=200');
    assert.equal(result.status, 200);
    assert.ok(result.body.bookings.length > 0);
    assert.ok(result.body.bookings.every((booking) => booking.guest.id === me.body.user.id));
  });

  test('staff see everyone, and can search by reference', async () => {
    const all = await staff.get('/api/bookings?limit=5');
    assert.ok(all.body.total >= 64);
    const reference = all.body.bookings[0].reference;
    const found = await staff.get(`/api/bookings?q=${reference}`);
    assert.equal(found.body.bookings[0].reference, reference);
  });

  test("404: a guest opening another guest's booking (not 403, so its existence isn't revealed)", async () => {
    const all = await staff.get('/api/bookings?limit=200');
    const me = await guest.get('/api/auth/me');
    const someoneElses = all.body.bookings.find((booking) => booking.guest.id !== me.body.user.id);
    assert.equal((await guest.get(`/api/bookings/${someoneElses.id}`)).status, 404);
  });

  test('400: an invalid filter', async () => {
    assert.equal((await staff.get('/api/bookings?status=teleported')).status, 400);
  });

  test("sort=newest puts the booking made last on top (the front desk's list)", async () => {
    const made = await guest.post('/api/bookings', { unitId: 17, checkIn: day(300), checkOut: day(301), guests: 1 });
    assert.equal(made.status, 201);
    const newest = await staff.get('/api/bookings?sort=newest&limit=5');
    assert.equal(newest.body.bookings[0].id, made.body.booking.id);
    const times = newest.body.bookings.map((booking) => booking.createdAt);
    assert.deepEqual(times, [...times].sort().reverse());
    assert.equal((await staff.get('/api/bookings?sort=sideways')).status, 400);
  });
});

describe('PUT /api/bookings/:id (edit)', () => {
  test('200: a guest changes the dates of an unpaid booking and it is re-priced', async () => {
    const created = await guest.post('/api/bookings', { unitId: 16, checkIn: day(260), checkOut: day(261), guests: 1 });
    const edited = await guest.put(`/api/bookings/${created.body.booking.id}`, {
      checkIn: day(260),
      checkOut: day(263),
      guests: 2,
      notes: 'Extended',
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.booking.nights, 3);
    assert.ok(edited.body.booking.totalAmount > created.body.booking.totalAmount);
    assert.equal(edited.body.booking.notes, 'Extended');
  });

  test('409: moving onto nights someone else holds', async () => {
    const first = await guest.post('/api/bookings', { unitId: 17, checkIn: day(270), checkOut: day(272), guests: 1 });
    const second = await guest.post('/api/bookings', { unitId: 17, checkIn: day(275), checkOut: day(276), guests: 1 });
    const moved = await guest.put(`/api/bookings/${second.body.booking.id}`, { checkIn: day(271), checkOut: day(273) });
    assert.equal(first.status, 201);
    assert.equal(moved.status, 409);
    assert.ok(moved.body.fields.checkIn);
  });

  test('400: more guests than the unit holds', async () => {
    const created = await guest.post('/api/bookings', { unitId: 18, checkIn: day(280), checkOut: day(281), guests: 1 });
    const result = await guest.put(`/api/bookings/${created.body.booking.id}`, { guests: 9 });
    assert.equal(result.status, 400);
    assert.match(result.body.fields.guests, /fits up to/);
  });
});

describe('PATCH /api/bookings/:id/status (the stay, start to finish)', () => {
  test('pay → confirm → check in → collect balance → check out', async () => {
    const created = await guest.post('/api/bookings', { unitId: 19, checkIn: day(290), checkOut: day(292), guests: 2 });
    const id = created.body.booking.id;

    // Confirming before the down payment is refused.
    assert.equal((await staff.patch(`/api/bookings/${id}/status`, { status: 'confirmed' })).status, 409);

    // Recording the down payment confirms the booking automatically.
    const payment = await staff.post(`/api/bookings/${id}/payments`, { amount: created.body.booking.downPayment, method: 'cash' });
    assert.equal(payment.status, 201);
    assert.equal((await staff.get(`/api/bookings/${id}`)).body.booking.status, 'confirmed');

    // Check-in opens on the check-in date: move the stay to today to continue.
    await run(server.db, 'UPDATE bookings SET check_in = ?, check_out = ? WHERE id = ?', [today, day(2), id]);
    const checkedIn = await staff.patch(`/api/bookings/${id}/status`, { status: 'checked_in' });
    assert.equal(checkedIn.status, 200);
    assert.ok(checkedIn.body.booking.checkedInAt);

    // Check-out needs the balance first.
    assert.equal((await staff.patch(`/api/bookings/${id}/status`, { status: 'checked_out' })).status, 409);
    const balance = checkedIn.body.booking.balance;
    const tooMuch = await staff.post(`/api/bookings/${id}/payments`, { amount: balance + 1, method: 'gcash' });
    assert.equal(tooMuch.status, 400);
    assert.match(tooMuch.body.fields.amount, /more than/);
    assert.equal((await staff.post(`/api/bookings/${id}/payments`, { amount: balance, method: 'gcash' })).status, 201);
    const checkedOut = await staff.patch(`/api/bookings/${id}/status`, { status: 'checked_out' });
    assert.equal(checkedOut.status, 200);
    assert.equal(checkedOut.body.booking.balance, 0);

    // The booking page shows the full history.
    const detail = await staff.get(`/api/bookings/${id}`);
    const actions = detail.body.history.map((entry) => entry.action);
    assert.deepEqual(actions, [
      'booking.created',
      'payment.received',
      'booking.status_changed',
      'booking.status_changed',
      'payment.received',
      'booking.status_changed',
    ]);
  });

  test('a guest can cancel their own booking but not check in', async () => {
    const created = await guest.post('/api/bookings', { unitId: 20, checkIn: day(300), checkOut: day(301), guests: 2 });
    const id = created.body.booking.id;
    assert.equal((await guest.patch(`/api/bookings/${id}/status`, { status: 'checked_in' })).status, 403);
    const cancelled = await guest.patch(`/api/bookings/${id}/status`, { status: 'cancelled', reason: 'Plans changed' });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.booking.cancelReason, 'Plans changed');
    // The dates are free again.
    assert.equal((await guest.post('/api/bookings', { unitId: 20, checkIn: day(300), checkOut: day(301), guests: 1 })).status, 201);
  });
});

describe('DELETE /api/bookings/:id', () => {
  test('204: a guest deletes their own unpaid booking', async () => {
    const created = await guest.post('/api/bookings', { unitId: 21, checkIn: day(310), checkOut: day(311), guests: 1 });
    assert.equal((await guest.delete(`/api/bookings/${created.body.booking.id}`)).status, 204);
    assert.equal((await guest.get(`/api/bookings/${created.body.booking.id}`)).status, 404);
  });

  test('409: a booking with payments cannot be deleted (cancel it instead)', async () => {
    const created = await guest.post('/api/bookings', { unitId: 22, checkIn: day(320), checkOut: day(321), guests: 1 });
    await staff.post(`/api/bookings/${created.body.booking.id}/payments`, { amount: 500, method: 'cash' });
    assert.equal((await owner.delete(`/api/bookings/${created.body.booking.id}`)).status, 409);
  });

  test('403: staff cannot delete bookings', async () => {
    const created = await guest.post('/api/bookings', { unitId: 21, checkIn: day(330), checkOut: day(331), guests: 1 });
    assert.equal((await staff.delete(`/api/bookings/${created.body.booking.id}`)).status, 403);
  });

  test("regression: a new booking never reuses a deleted booking's id (or inherits its history)", async () => {
    const first = await guest.post('/api/bookings', { unitId: 21, checkIn: day(335), checkOut: day(336), guests: 1 });
    await guest.patch(`/api/bookings/${first.body.booking.id}/status`, { status: 'cancelled', reason: 'test' });
    assert.equal((await guest.delete(`/api/bookings/${first.body.booking.id}`)).status, 204);

    const second = await guest.post('/api/bookings', { unitId: 21, checkIn: day(335), checkOut: day(336), guests: 1 });
    assert.notEqual(second.body.booking.id, first.body.booking.id);
    const history = (await guest.get(`/api/bookings/${second.body.booking.id}`)).body.history;
    assert.deepEqual(
      history.map((entry) => entry.action),
      ['booking.created'],
    );
  });

  test('404: deleting a booking that does not exist', async () => {
    assert.equal((await owner.delete('/api/bookings/999999')).status, 404);
  });
});

describe('unpaid holds expire', () => {
  test('an unpaid booking older than 24 hours frees its dates', async () => {
    const created = await guest.post('/api/bookings', { unitId: 22, checkIn: day(340), checkOut: day(342), guests: 1 });
    await run(server.db, 'UPDATE bookings SET created_at = ? WHERE id = ?', [
      new Date(Date.now() - 25 * 3600 * 1000).toISOString(),
      created.body.booking.id,
    ]);
    assert.equal((await guest.post('/api/bookings', { unitId: 22, checkIn: day(340), checkOut: day(341), guests: 1 })).status, 201);
    assert.equal((await guest.get(`/api/bookings/${created.body.booking.id}`)).body.booking.status, 'expired');
  });
});

describe('units (owner)', () => {
  test('201 → 200 → 204: create, edit and delete a unit', async () => {
    const created = await owner.post('/api/units', {
      code: 'C-99',
      name: 'Test Kubo',
      kind: 'cottage',
      capacity: 4,
      baseRate: 700,
      amenities: ['Table'],
    });
    assert.equal(created.status, 201);
    const id = created.body.unit.id;
    const edited = await owner.put(`/api/units/${id}`, { code: 'C-99', name: 'Test Kubo (renamed)', kind: 'cottage', capacity: 5, baseRate: 750 });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.unit.capacity, 5);
    assert.equal((await owner.delete(`/api/units/${id}`)).status, 204);
  });

  test('409: duplicate unit code; 409: deleting a unit with booking history', async () => {
    const duplicate = await owner.post('/api/units', { code: 'C-01', name: 'Dup', kind: 'cottage', capacity: 4, baseRate: 700 });
    assert.equal(duplicate.status, 409);
    assert.ok(duplicate.body.fields.code);
    assert.equal((await owner.delete('/api/units/1')).status, 409);
  });

  test('400: a unit with an invalid rate and type', async () => {
    const result = await owner.post('/api/units', { code: 'X-1', name: 'Bad unit', kind: 'yacht', capacity: 0, baseRate: 5 });
    assert.equal(result.status, 400);
    assert.deepEqual(Object.keys(result.body.fields).sort(), ['baseRate', 'capacity', 'kind']);
  });
});
