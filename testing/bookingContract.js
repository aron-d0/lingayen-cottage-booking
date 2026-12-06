import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

// The booking-feature contract: the behaviour ANY implementation of
// "book a cottage" must have to be safe for a real resort. The same
// tests run against two implementations:
//
//   test/booking-contract.test.js  → the engineered system (npm test, all pass)
//   ai-slop/slop-contract.spec.js  → the unreviewed AI version (npm run test:slop, most fail)
//
// `target()` returns { post(path, body) → { status, body }, unitId, capacity, day(n) }.

export function runBookingContract(label, target) {
  describe(`booking contract: ${label}`, () => {
    test('1. a valid booking is created with 201 Created', async () => {
      const t = target();
      const result = await t.post('/api/bookings', { unitId: t.unitId, checkIn: t.day(100), checkOut: t.day(102), guests: 1 });
      assert.equal(result.status, 201);
    });

    test('2. the same unit cannot be double-booked for overlapping nights (409)', async () => {
      const t = target();
      await t.post('/api/bookings', { unitId: t.unitId, checkIn: t.day(110), checkOut: t.day(113), guests: 1 });
      const overlap = await t.post('/api/bookings', { unitId: t.unitId, checkIn: t.day(111), checkOut: t.day(112), guests: 1 });
      assert.equal(overlap.status, 409);
    });

    test('3. two simultaneous requests for the same nights: only one succeeds', async () => {
      const t = target();
      const body = { unitId: t.unitId, checkIn: t.day(120), checkOut: t.day(122), guests: 1 };
      const statuses = (await Promise.all([t.post('/api/bookings', body), t.post('/api/bookings', body)])).map((r) => r.status).sort();
      assert.deepEqual(statuses, [201, 409]);
    });

    test('4. check-out before check-in is rejected (400)', async () => {
      const t = target();
      const result = await t.post('/api/bookings', { unitId: t.unitId, checkIn: t.day(130), checkOut: t.day(129), guests: 1 });
      assert.equal(result.status, 400);
    });

    test('5. a check-in date in the past is rejected (400)', async () => {
      const t = target();
      const result = await t.post('/api/bookings', { unitId: t.unitId, checkIn: t.day(-5), checkOut: t.day(-3), guests: 1 });
      assert.equal(result.status, 400);
    });

    test('6. an impossible date like Feb 31 is rejected (400)', async () => {
      const t = target();
      const year = Number(t.day(0).slice(0, 4)) + 1;
      const result = await t.post('/api/bookings', { unitId: t.unitId, checkIn: `${year}-02-31`, checkOut: `${year}-03-02`, guests: 1 });
      assert.equal(result.status, 400);
    });

    test('7. more guests than the unit holds is rejected (400)', async () => {
      const t = target();
      const result = await t.post('/api/bookings', { unitId: t.unitId, checkIn: t.day(140), checkOut: t.day(141), guests: t.capacity + 5 });
      assert.equal(result.status, 400);
    });

    test('8. missing fields are rejected (400)', async () => {
      const t = target();
      const result = await t.post('/api/bookings', {});
      assert.equal(result.status, 400);
    });

    test('9. a price sent by the browser is ignored; the server computes it', async () => {
      const t = target();
      const result = await t.post('/api/bookings', {
        unitId: t.unitId,
        checkIn: t.day(150),
        checkOut: t.day(152),
        guests: 1,
        totalAmount: 1,
        totalPrice: 1,
        price: 1,
      });
      const booking = result.body.booking ?? result.body;
      const total = booking.totalAmount ?? booking.totalPrice ?? booking.price;
      assert.ok(total > 1, `expected the server's price, got ${total}`);
    });

    test('10. errors use one JSON shape: { "error": "message" }', async () => {
      const t = target();
      const result = await t.post('/api/bookings', { unitId: t.unitId, checkIn: 'not-a-date', checkOut: t.day(1), guests: 1 });
      assert.equal(typeof result.body?.error, 'string');
    });
  });
}
